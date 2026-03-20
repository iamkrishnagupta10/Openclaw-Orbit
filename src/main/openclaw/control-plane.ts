import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import { log as _log } from '../logger'
import type {
  BackendMode,
  EnrichedError,
  GatewayConnectionSettings,
  HealthReport,
  ModelChoice,
  NormalizedEvent,
  RunOptions,
  SessionLoadMessage,
  SessionMeta,
  SessionPatchInput,
  SkillStatusEntry,
  TabRegistryEntry,
  TabStatus,
} from '../../shared/types'
import { CliAdapter } from './cli-adapter'
import {
  GatewayAdapter,
  buildGatewayAttachmentPayload,
  getAssistantText,
  getUsageSnapshot,
} from './gateway-adapter'
import { getConnectionSettings, getConnectionSettingsWithSecrets } from './settings'

type QueuedRequest = {
  requestId: string
  tabId: string
  options: RunOptions
  resolve: () => void
  reject: (reason: Error) => void
}

type RuntimeTab = TabRegistryEntry & {
  deliverEnabled: boolean
  thinkingLevel: string | null
  verboseLevel: string | null
  model: string | null
  availableModels: ModelChoice[]
  connectionSettings: GatewayConnectionSettings
}

function log(message: string): void {
  _log('OpenClawControlPlane', message)
}

function shortId(): string {
  return randomUUID().split('-')[0]
}

function nextSessionKey(): string {
  return `overlay-${shortId()}`
}

function mapDecision(optionId: string): string {
  switch (optionId) {
    case 'allow-always':
      return 'allow-always'
    case 'deny':
      return 'deny'
    default:
      return 'allow-once'
  }
}

function stringifyToolPayload(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error))
}

export class ControlPlane extends EventEmitter {
  private readonly tabs = new Map<string, RuntimeTab>()
  private readonly queue: QueuedRequest[] = []
  private readonly runToTab = new Map<string, string>()
  private readonly runText = new Map<string, string>()
  private readonly runToolIndex = new Map<string, number>()
  private readonly cli = new CliAdapter()
  private readonly gateway: GatewayAdapter
  private permissionMode: 'ask' | 'auto' = 'ask'
  private defaultAgentId = 'main'
  private availableModels: ModelChoice[] = []
  private gatewaySkills: SkillStatusEntry[] = []
  private started = false

  constructor(appVersion: string) {
    super()
    this.gateway = new GatewayAdapter(() => getConnectionSettingsWithSecrets(), () => appVersion)
    this.wireGateway()
  }

  ensureStarted(): void {
    if (this.started) return
    this.started = true
    this.gateway.start()
  }

  createTab(): { tabId: string; sessionKey: string; agentId: string } {
    const tabId = randomUUID()
    const settings = getConnectionSettings()
    const tab: RuntimeTab = {
      tabId,
      claudeSessionId: null,
      sessionKey: nextSessionKey(),
      agentId: this.defaultAgentId || 'main',
      status: 'idle',
      activeRequestId: null,
      activeRunId: null,
      runPid: null,
      createdAt: Date.now(),
      lastActivityAt: Date.now(),
      promptCount: 0,
      backendMode: this.gateway.getSnapshot().backendMode,
      connectionState: this.gateway.getSnapshot().connectionState,
      deliverEnabled: false,
      thinkingLevel: null,
      verboseLevel: null,
      model: null,
      availableModels: this.availableModels,
      connectionSettings: settings,
    }
    this.tabs.set(tabId, tab)
    this.emitTabConnection(tabId)
    this.emitTabSessionSettings(tabId)
    return { tabId, sessionKey: tab.sessionKey!, agentId: tab.agentId }
  }

  initSession(tabId: string): void {
    if (!this.tabs.has(tabId)) return
    this.emitTabConnection(tabId)
    this.emitTabSessionSettings(tabId)
  }

  resetTabSession(tabId: string): void {
    const tab = this.tabs.get(tabId)
    if (!tab) return
    const previousStatus = tab.status
    tab.sessionKey = nextSessionKey()
    tab.claudeSessionId = tab.sessionKey
    tab.activeRunId = null
    tab.activeRequestId = null
    tab.status = 'idle'
    this.emitTabSessionSettings(tabId)
    this.emit('tab-status-change', tabId, 'idle', previousStatus)
  }

  closeTab(tabId: string): void {
    const tab = this.tabs.get(tabId)
    if (!tab) return
    if (tab.activeRequestId) {
      void this.cancel(tab.activeRequestId)
    }
    this.tabs.delete(tabId)
    for (const [runId, ownerTabId] of this.runToTab.entries()) {
      if (ownerTabId === tabId) {
        this.runToTab.delete(runId)
        this.runText.delete(runId)
        this.runToolIndex.delete(runId)
      }
    }
    for (let index = this.queue.length - 1; index >= 0; index -= 1) {
      if (this.queue[index].tabId === tabId) {
        this.queue[index].reject(new Error('Tab closed'))
        this.queue.splice(index, 1)
      }
    }
  }

  async refreshConnection(): Promise<void> {
    this.ensureStarted()
    await this.gateway.stop()
    this.gateway.start()
    for (const tabId of this.tabs.keys()) {
      this.emitTabConnection(tabId)
      this.emitTabSessionSettings(tabId)
    }
  }

  setPermissionMode(mode: 'ask' | 'auto'): void {
    this.permissionMode = mode
  }

  async respondToPermission(_tabId: string, questionId: string, optionId: string): Promise<boolean> {
    if (!this.gateway.isConnected()) return false
    return await this.gateway.resolveApproval(questionId, mapDecision(optionId))
  }

  async submitPrompt(tabId: string, requestId: string, options: RunOptions): Promise<void> {
    const tab = this.tabs.get(tabId)
    if (!tab) throw new Error('Tab not found')

    if (tab.status === 'running' || tab.status === 'connecting') {
      await new Promise<void>((resolve, reject) => {
        this.queue.push({ tabId, requestId, options, resolve, reject })
      })
      return
    }

    tab.activeRequestId = requestId
    tab.status = 'connecting'
    tab.promptCount += 1
    tab.lastActivityAt = Date.now()
    tab.sessionKey = options.sessionKey || tab.sessionKey || nextSessionKey()
    tab.claudeSessionId = tab.sessionKey
    tab.agentId = options.agentId || tab.agentId || this.defaultAgentId || 'main'
    tab.model = options.model || tab.model
    tab.thinkingLevel = options.thinkingLevel ?? tab.thinkingLevel
    tab.verboseLevel = options.verboseLevel ?? tab.verboseLevel
    tab.deliverEnabled = options.deliver ?? tab.deliverEnabled
    tab.availableModels = this.availableModels

    this.emitTabConnection(tabId)
    this.emitTabSessionSettings(tabId)
    this.emit('tab-status-change', tabId, 'connecting', 'idle')

    try {
      await this.dispatchPrompt(tabId, requestId, options)
    } catch (error) {
      const err = toError(error)
      tab.activeRequestId = null
      tab.status = 'failed'
      this.emit('error', tabId, {
        message: err.message,
        stderrTail: [],
        exitCode: null,
        elapsedMs: 0,
        toolCallCount: 0,
      } satisfies EnrichedError)
      this.emit('event', tabId, {
        type: 'error',
        message: err.message,
        isError: true,
        sessionId: tab.sessionKey || undefined,
      } satisfies NormalizedEvent)
      this.processQueue(tabId)
      throw err
    }
  }

  async retry(tabId: string, requestId: string, options: RunOptions): Promise<void> {
    await this.submitPrompt(tabId, requestId, options)
  }

  async cancel(requestId: string): Promise<boolean> {
    const tab = [...this.tabs.values()].find((entry) => entry.activeRequestId === requestId)
    if (!tab) {
      for (let index = this.queue.length - 1; index >= 0; index -= 1) {
        if (this.queue[index].requestId === requestId) {
          const [queued] = this.queue.splice(index, 1)
          queued.reject(new Error('Cancelled'))
          return true
        }
      }
      return this.cli.abort(requestId)
    }

    if (tab.backendMode === 'gateway' && tab.sessionKey) {
      await this.gateway.abort(tab.sessionKey, tab.activeRunId)
      return true
    }

    return this.cli.abort(requestId)
  }

  async cancelTab(tabId: string): Promise<boolean> {
    const tab = this.tabs.get(tabId)
    if (!tab?.activeRequestId) return false
    return await this.cancel(tab.activeRequestId)
  }

  getHealth(): HealthReport {
    const snapshot = this.gateway.getSnapshot()
    return {
      tabs: [...this.tabs.values()].map((tab) => ({
        tabId: tab.tabId,
        status: tab.status,
        activeRequestId: tab.activeRequestId,
        claudeSessionId: tab.claudeSessionId,
        sessionKey: tab.sessionKey,
        agentId: tab.agentId,
        alive: tab.status !== 'dead',
      })),
      queueDepth: this.queue.length,
      backendMode: snapshot.backendMode,
      configuredBackendMode: snapshot.configuredBackendMode,
      connectionState: snapshot.connectionState,
      gatewayUrl: snapshot.gatewayUrl,
      serverVersion: snapshot.serverVersion,
      error: snapshot.error,
    }
  }

  getDefaultAgentId(): string {
    return this.defaultAgentId
  }

  getAvailableModels(): ModelChoice[] {
    return [...this.availableModels]
  }

  async listSessions(agentId?: string): Promise<SessionMeta[]> {
    if (!this.gateway.isConnected()) return []
    return await this.gateway.listSessions(agentId)
  }

  async loadSession(sessionKey: string): Promise<SessionLoadMessage[]> {
    if (!this.gateway.isConnected()) return []
    return await this.gateway.loadHistory(sessionKey)
  }

  async patchSession(tabId: string, patch: SessionPatchInput): Promise<void> {
    const tab = this.tabs.get(tabId)
    if (!tab) return

    if (patch.model !== undefined) tab.model = patch.model
    if (patch.thinkingLevel !== undefined) tab.thinkingLevel = patch.thinkingLevel
    if (patch.verboseLevel !== undefined) tab.verboseLevel = patch.verboseLevel
    if (patch.deliverEnabled !== undefined) tab.deliverEnabled = patch.deliverEnabled

    if (this.gateway.isConnected() && tab.sessionKey) {
      await this.gateway.patchSession(tab.sessionKey, patch)
    }

    this.emitTabSessionSettings(tabId)
  }

  async listSkills(agentId?: string): Promise<SkillStatusEntry[]> {
    if (!this.gateway.isConnected()) return this.gatewaySkills
    this.gatewaySkills = await this.gateway.listSkills(agentId || this.defaultAgentId)
    return this.gatewaySkills
  }

  async installSkill(name: string, installId: string): Promise<{ ok: boolean; error?: string }> {
    const result = await this.gateway.installSkill(name, installId)
    if (result.ok) {
      void this.listSkills()
    }
    return result
  }

  async updateSkill(skillKey: string, update: { enabled?: boolean; apiKey?: string; env?: Record<string, string> }): Promise<{ ok: boolean; error?: string }> {
    const result = await this.gateway.updateSkill(skillKey, update)
    if (result.ok) {
      void this.listSkills()
    }
    return result
  }

  shutdown(): void {
    this.started = false
    void this.gateway.stop()
  }

  private wireGateway(): void {
    this.gateway.on('connection', () => {
      for (const tabId of this.tabs.keys()) {
        this.emitTabConnection(tabId)
      }
    })

    this.gateway.on('bootstrap', (payload: { defaultAgentId: string; availableModels: ModelChoice[] }) => {
      this.defaultAgentId = payload.defaultAgentId || 'main'
      this.availableModels = payload.availableModels || []
      for (const tab of this.tabs.values()) {
        tab.availableModels = this.availableModels
        if (!tab.agentId || tab.agentId === 'main') {
          tab.agentId = this.defaultAgentId
        }
      }
      for (const tabId of this.tabs.keys()) {
        this.emitTabSessionSettings(tabId)
      }
    })

    this.gateway.on('gateway-event', (eventName: string, payload: unknown) => {
      switch (eventName) {
        case 'chat':
          this.handleChatEvent(payload)
          break
        case 'agent':
          this.handleAgentEvent(payload)
          break
        case 'exec.approval.requested':
          this.handleApprovalRequested(payload)
          break
        case 'exec.approval.resolved':
          this.handleApprovalResolved(payload)
          break
        case 'health':
          this.broadcastStatus('Gateway health update received.')
          break
        case 'presence':
          this.broadcastStatus('Gateway presence updated.')
          break
      }
    })
  }

  private async dispatchPrompt(tabId: string, requestId: string, options: RunOptions): Promise<void> {
    const tab = this.tabs.get(tabId)
    if (!tab) throw new Error('Tab not found')

    const configuredMode: BackendMode = getConnectionSettings().backendMode
    const useGateway = configuredMode !== 'cli-only' && this.gateway.isConnected()

    if (useGateway) {
      tab.backendMode = 'gateway'
      tab.connectionState = 'connected'
      if (tab.sessionKey) {
        await this.gateway.patchSession(tab.sessionKey, {
          model: options.model ?? tab.model,
          thinkingLevel: options.thinkingLevel ?? tab.thinkingLevel,
          verboseLevel: options.verboseLevel ?? tab.verboseLevel,
        })
      }

      await this.gateway.sendChat({
        sessionKey: tab.sessionKey!,
        message: options.prompt,
        thinkingLevel: options.thinkingLevel ?? tab.thinkingLevel,
        verboseLevel: options.verboseLevel ?? tab.verboseLevel,
        deliver: options.deliver ?? tab.deliverEnabled,
        attachments: options.attachments ? buildGatewayAttachmentPayload(options.attachments) : undefined,
        idempotencyKey: requestId,
      })
      return
    }

    if (configuredMode === 'gateway-only') {
      throw new Error(this.gateway.getSnapshot().error || 'Gateway is unavailable.')
    }

    tab.backendMode = 'cli'
    tab.connectionState = 'degraded'
    const result = await this.cli.send({
      requestId,
      message: options.prompt,
      agentId: tab.agentId,
      model: options.model ?? tab.model ?? undefined,
      thinkingLevel: options.thinkingLevel ?? tab.thinkingLevel,
      verboseLevel: options.verboseLevel ?? tab.verboseLevel,
    })

    if (result.text) {
      this.emit('event', tabId, {
        type: 'text_chunk',
        text: result.text,
      } satisfies NormalizedEvent)
    }

    tab.activeRequestId = null
    tab.activeRunId = null
    tab.status = 'completed'
    this.emit('tab-status-change', tabId, 'completed', 'connecting')
    this.emit('event', tabId, {
      type: 'task_complete',
      result: result.text,
      costUsd: 0,
      durationMs: result.durationMs,
      numTurns: 1,
      usage: result.usage,
      sessionId: tab.sessionKey || requestId,
    } satisfies NormalizedEvent)
    this.processQueue(tabId)
  }

  private handleChatEvent(payload: unknown): void {
    if (!payload || typeof payload !== 'object') return
    const event = payload as Record<string, unknown>
    const sessionKey = typeof event.sessionKey === 'string' ? event.sessionKey : ''
    const runId = typeof event.runId === 'string' ? event.runId : ''
    const state = typeof event.state === 'string' ? event.state : ''
    if (!sessionKey || !runId) return

    const tabId = [...this.tabs.values()].find((tab) => tab.sessionKey === sessionKey)?.tabId
    if (!tabId) return
    const tab = this.tabs.get(tabId)
    if (!tab) return

    this.runToTab.set(runId, tabId)
    tab.activeRunId = runId
    tab.claudeSessionId = sessionKey
    tab.sessionKey = sessionKey
    tab.lastActivityAt = Date.now()

    const message = event.message
    const fullText = getAssistantText(message)
    const previousText = this.runText.get(runId) || ''
    if (fullText && fullText.length > previousText.length && fullText.startsWith(previousText)) {
      const chunk = fullText.slice(previousText.length)
      if (chunk) {
        if (tab.status !== 'running') {
          const previousStatus = tab.status
          tab.status = 'running'
          this.emit('tab-status-change', tabId, 'running', previousStatus)
        }
        this.emit('event', tabId, {
          type: 'text_chunk',
          text: chunk,
        } satisfies NormalizedEvent)
      }
      this.runText.set(runId, fullText)
    } else if (state === 'final' && fullText && fullText !== previousText) {
      this.emit('event', tabId, {
        type: 'text_chunk',
        text: fullText,
      } satisfies NormalizedEvent)
      this.runText.set(runId, fullText)
    }

    if (state === 'final') {
      tab.activeRequestId = null
      tab.activeRunId = null
      const previousStatus = tab.status
      tab.status = 'completed'
      this.emit('tab-status-change', tabId, 'completed', previousStatus)
      this.emit('event', tabId, {
        type: 'task_complete',
        result: fullText,
        costUsd: 0,
        durationMs: 0,
        numTurns: 1,
        usage: getUsageSnapshot(event.usage),
        sessionId: sessionKey,
      } satisfies NormalizedEvent)
      this.runText.delete(runId)
      this.runToolIndex.delete(runId)
      this.runToTab.delete(runId)
      this.processQueue(tabId)
      return
    }

    if (state === 'aborted') {
      tab.activeRequestId = null
      tab.activeRunId = null
      const previousStatus = tab.status
      tab.status = 'failed'
      this.emit('tab-status-change', tabId, 'failed', previousStatus)
      this.emit('event', tabId, {
        type: 'error',
        message: 'Run aborted.',
        isError: true,
        sessionId: sessionKey,
      } satisfies NormalizedEvent)
      this.runText.delete(runId)
      this.runToolIndex.delete(runId)
      this.runToTab.delete(runId)
      this.processQueue(tabId)
      return
    }

    if (state === 'error') {
      tab.activeRequestId = null
      tab.activeRunId = null
      const previousStatus = tab.status
      tab.status = 'failed'
      this.emit('tab-status-change', tabId, 'failed', previousStatus)
      this.emit('event', tabId, {
        type: 'error',
        message: typeof event.errorMessage === 'string' ? event.errorMessage : 'Run failed.',
        isError: true,
        sessionId: sessionKey,
      } satisfies NormalizedEvent)
      this.runText.delete(runId)
      this.runToolIndex.delete(runId)
      this.runToTab.delete(runId)
      this.processQueue(tabId)
    }
  }

  private handleAgentEvent(payload: unknown): void {
    if (!payload || typeof payload !== 'object') return
    const event = payload as Record<string, unknown>
    const runId = typeof event.runId === 'string' ? event.runId : ''
    const stream = typeof event.stream === 'string' ? event.stream : ''
    if (!runId || stream !== 'tool') return

    const tabId = this.runToTab.get(runId)
    if (!tabId) return
    const data = (event.data && typeof event.data === 'object' ? event.data : {}) as Record<string, unknown>
    const phase = typeof data.phase === 'string' ? data.phase : ''
    const toolId = typeof data.toolCallId === 'string' ? data.toolCallId : `${runId}-tool-${this.runToolIndex.get(runId) || 0}`
    const toolName = typeof data.name === 'string' ? data.name : 'tool'

    if (phase === 'start') {
      const index = (this.runToolIndex.get(runId) || 0) + 1
      this.runToolIndex.set(runId, index)
      this.emit('event', tabId, {
        type: 'tool_call',
        toolName,
        toolId,
        index,
      } satisfies NormalizedEvent)

      const argsText = stringifyToolPayload(data.args)
      if (argsText) {
        this.emit('event', tabId, {
          type: 'tool_call_update',
          toolId,
          partialInput: argsText,
        } satisfies NormalizedEvent)
      }
      return
    }

    if (phase === 'update') {
      const partialText = stringifyToolPayload(data.partialResult)
      if (partialText) {
        this.emit('event', tabId, {
          type: 'tool_call_update',
          toolId,
          partialInput: partialText,
        } satisfies NormalizedEvent)
      }
      return
    }

    if (phase === 'result' || phase === 'stop') {
      this.emit('event', tabId, {
        type: 'tool_call_complete',
        index: this.runToolIndex.get(runId) || 1,
      } satisfies NormalizedEvent)
    }
  }

  private handleApprovalRequested(payload: unknown): void {
    if (!payload || typeof payload !== 'object') return
    const request = (payload as Record<string, unknown>).request
    const event = (request && typeof request === 'object' ? request : payload) as Record<string, unknown>
    const questionId = typeof event.id === 'string' ? event.id : ''
    const sessionKey = typeof event.sessionKey === 'string' ? event.sessionKey : ''
    const tabId = [...this.tabs.values()].find((tab) => tab.sessionKey === sessionKey)?.tabId
    if (!tabId || !questionId) return

    if (this.permissionMode === 'auto') {
      void this.gateway.resolveApproval(questionId, 'allow-once')
      return
    }

    const commandText =
      typeof event.command === 'string'
        ? event.command
        : stringifyToolPayload((event.systemRunPlan as Record<string, unknown> | undefined)?.commandText)

    this.emit('event', tabId, {
      type: 'permission_request',
      questionId,
      toolName: 'Exec approval',
      toolDescription: commandText || 'Approve command execution',
      toolInput: {
        command: commandText,
        cwd: (event.systemRunPlan as Record<string, unknown> | undefined)?.cwd,
      },
      options: [
        { id: 'allow-once', label: 'Allow once' },
        { id: 'allow-always', label: 'Always allow' },
        { id: 'deny', label: 'Deny' },
      ],
    } satisfies NormalizedEvent)
  }

  private handleApprovalResolved(payload: unknown): void {
    if (!payload || typeof payload !== 'object') return
    const record = payload as Record<string, unknown>
    const sessionKey = typeof record.sessionKey === 'string' ? record.sessionKey : ''
    const tabId = [...this.tabs.values()].find((tab) => tab.sessionKey === sessionKey)?.tabId
    if (!tabId) return
    this.emit('event', tabId, {
      type: 'status',
      message: 'Approval resolved.',
    } satisfies NormalizedEvent)
  }

  private emitTabConnection(tabId: string): void {
    const tab = this.tabs.get(tabId)
    if (!tab) return
    const snapshot = this.gateway.getSnapshot()
    tab.backendMode = snapshot.backendMode
    tab.connectionState = snapshot.connectionState
    this.emit('event', tabId, {
      type: 'connection_update',
      connected: snapshot.connectionState === 'connected',
      state: snapshot.connectionState,
      backendMode: snapshot.backendMode,
      configuredBackendMode: snapshot.configuredBackendMode,
      gatewayUrl: snapshot.gatewayUrl,
      serverVersion: snapshot.serverVersion,
      error: snapshot.error,
    } satisfies NormalizedEvent)
  }

  private emitTabSessionSettings(tabId: string): void {
    const tab = this.tabs.get(tabId)
    if (!tab) return
    if (!tab.sessionKey) {
      tab.sessionKey = nextSessionKey()
      tab.claudeSessionId = tab.sessionKey
    }
    this.emit('event', tabId, {
      type: 'session_settings',
      sessionKey: tab.sessionKey,
      agentId: tab.agentId,
      model: tab.model,
      thinkingLevel: tab.thinkingLevel,
      verboseLevel: tab.verboseLevel,
      deliverEnabled: tab.deliverEnabled,
      availableModels: this.availableModels,
    } satisfies NormalizedEvent)
  }

  private processQueue(tabId: string): void {
    const nextIndex = this.queue.findIndex((entry) => entry.tabId === tabId)
    if (nextIndex === -1) return
    const next = this.queue.splice(nextIndex, 1)[0]
    this.submitPrompt(next.tabId, next.requestId, next.options)
      .then(next.resolve)
      .catch(next.reject)
  }

  private broadcastStatus(message: string): void {
    for (const tabId of this.tabs.keys()) {
      this.emit('event', tabId, {
        type: 'status',
        message,
      } satisfies NormalizedEvent)
    }
  }
}
