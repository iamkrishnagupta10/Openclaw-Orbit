import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import WebSocket from 'ws'
import type {
  ConnectionSnapshot,
  GatewayConnectionSettings,
  ModelChoice,
  SessionLoadMessage,
  SessionMeta,
  SessionPatchInput,
  SkillStatusEntry,
} from '../../shared/types'
import { loadOrCreateDeviceIdentity, publicKeyRawBase64UrlFromPem, signDevicePayload } from './device-identity'
import { getStoredDeviceToken, saveStoredDeviceIdentity } from './settings'

type PendingRequest = {
  resolve: (value: unknown) => void
  reject: (reason?: unknown) => void
  timeout: NodeJS.Timeout
}

type BootstrapState = {
  defaultAgentId: string
  availableModels: ModelChoice[]
}

const PROTOCOL_VERSION = 3
const DEFAULT_GATEWAY_URL = 'ws://127.0.0.1:18789'
const TOOL_EVENTS_CAP = 'tool-events'

function readString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function buildDeviceAuthPayloadV3(params: {
  deviceId: string
  clientId: string
  clientMode: string
  role: string
  scopes: string[]
  signedAtMs: number
  token?: string | null
  nonce: string
  platform?: string | null
  deviceFamily?: string | null
}): string {
  return [
    'v3',
    params.deviceId,
    params.clientId,
    params.clientMode,
    params.role,
    params.scopes.join(','),
    String(params.signedAtMs),
    params.token ?? '',
    params.nonce,
    params.platform ?? process.platform,
    params.deviceFamily ?? 'desktop',
  ].join('|')
}

function normalizeText(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (!entry || typeof entry !== 'object') return ''
        const block = entry as Record<string, unknown>
        if (block.type === 'text') return readString(block.text)
        return ''
      })
      .filter(Boolean)
      .join('\n')
  }
  return ''
}

function extractMessageText(message: unknown): string {
  if (!message || typeof message !== 'object') return ''
  const record = message as Record<string, unknown>
  if (typeof record.content === 'string') return record.content
  return normalizeText(record.content)
}

function extractUsage(usage: unknown) {
  if (!usage || typeof usage !== 'object') return {}
  const record = usage as Record<string, unknown>
  return {
    input_tokens: typeof record.input_tokens === 'number' ? record.input_tokens : undefined,
    output_tokens: typeof record.output_tokens === 'number' ? record.output_tokens : undefined,
    total_tokens: typeof record.total_tokens === 'number' ? record.total_tokens : undefined,
    cache_read_input_tokens:
      typeof record.cache_read_input_tokens === 'number' ? record.cache_read_input_tokens : undefined,
    cache_creation_input_tokens:
      typeof record.cache_creation_input_tokens === 'number' ? record.cache_creation_input_tokens : undefined,
  }
}

function flattenMissingRequirements(input: unknown): string[] {
  if (!input || typeof input !== 'object') return []
  const record = input as Record<string, unknown>
  const out: string[] = []
  for (const [key, value] of Object.entries(record)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        const text = String(item ?? '').trim()
        if (text) out.push(`${key}: ${text}`)
      }
      continue
    }
    if (value && typeof value === 'object') {
      for (const nested of flattenMissingRequirements(value)) out.push(`${key}: ${nested}`)
    }
  }
  return out
}

function normalizeHistoryMessages(messages: unknown[]): SessionLoadMessage[] {
  const normalized: SessionLoadMessage[] = []
  for (const message of messages) {
    if (!message || typeof message !== 'object') continue
    const record = message as Record<string, unknown>
    const role = readString(record.role, 'assistant')
    const timestamp = typeof record.timestamp === 'number' ? record.timestamp : Date.now()
    const content = record.content
    const text = normalizeText(content)

    if (role === 'assistant' && Array.isArray(content)) {
      for (const block of content) {
        if (!block || typeof block !== 'object') continue
        const entry = block as Record<string, unknown>
        if (entry.type === 'tool_use') {
          normalized.push({
            role: 'tool',
            content: '',
            toolName: readString(entry.name, 'tool'),
            timestamp,
            raw: block,
          })
        }
      }
    }

    if (text.trim()) {
      normalized.push({
        role: role || 'assistant',
        content: text,
        timestamp,
        raw: message,
      })
    }
  }
  return normalized
}

function normalizeSkills(report: unknown): SkillStatusEntry[] {
  if (!report || typeof report !== 'object') return []
  const skills = Array.isArray((report as { skills?: unknown[] }).skills)
    ? ((report as { skills?: unknown[] }).skills as unknown[])
    : []

  return skills.map((skill) => {
    const record = (skill && typeof skill === 'object' ? skill : {}) as Record<string, unknown>
    const install = Array.isArray(record.install) ? (record.install as Array<Record<string, unknown>>) : []
    const missingRequirements = flattenMissingRequirements(record.missing)
    const skillKey = readString(record.skillKey) || readString(record.name)
    return {
      id: skillKey,
      key: skillKey,
      skillKey,
      name: readString(record.name, 'Unnamed skill'),
      description: readString(record.description, 'No description provided.'),
      enabled: record.disabled === true ? false : true,
      installed: install.length === 0 && missingRequirements.length === 0,
      eligible: record.eligible !== false,
      installable: install.length > 0,
      installId: install.length > 0 ? readString(install[0]?.id) : undefined,
      author: record.bundled ? 'OpenClaw' : undefined,
      category: record.source ? String(record.source) : 'Skill',
      source: readString(record.source),
      homepage: readString(record.homepage) || undefined,
      bundled: record.bundled === true,
      blockedByAllowlist: record.blockedByAllowlist === true,
      disabled: record.disabled === true,
      missingRequirements,
      configChecks: Array.isArray(record.configChecks)
        ? (record.configChecks as Array<Record<string, unknown>>).map((check) => ({
            path: typeof check.path === 'string' ? check.path : undefined,
            ok: typeof check.ok === 'boolean' ? check.ok : undefined,
            label: typeof check.label === 'string' ? check.label : undefined,
            message: typeof check.message === 'string' ? check.message : undefined,
          }))
        : undefined,
      install: install.map((entry, index) => ({
        id: readString(entry.id, `install-${index}`),
        kind: readString(entry.kind, 'install'),
        label: readString(entry.label, 'Install'),
        bins: Array.isArray(entry.bins) ? entry.bins.map((bin) => String(bin)) : [],
      })),
      tags: [
        ...(record.bundled === true ? ['Bundled'] : []),
        ...(missingRequirements.length > 0 ? ['Setup needed'] : []),
      ],
    }
  })
}

export class GatewayAdapter extends EventEmitter {
  private ws: WebSocket | null = null
  private pending = new Map<string, PendingRequest>()
  private reconnectTimer: NodeJS.Timeout | null = null
  private challengeNonce: string | null = null
  private stopped = false
  private snapshot: ConnectionSnapshot
  private bootstrapState: BootstrapState = {
    defaultAgentId: 'main',
    availableModels: [],
  }

  constructor(
    private readonly getSettings: () => GatewayConnectionSettings,
    private readonly getAppVersion: () => string,
  ) {
    super()
    const settings = this.getSettings()
    this.snapshot = {
      backendMode: settings.backendMode === 'cli-only' ? 'cli' : 'gateway',
      configuredBackendMode: settings.backendMode,
      connectionState: settings.backendMode === 'cli-only' ? 'degraded' : 'disconnected',
      gatewayUrl: settings.gatewayUrl || DEFAULT_GATEWAY_URL,
      serverVersion: null,
      error: settings.backendMode === 'cli-only' ? 'CLI-only mode enabled.' : null,
    }
  }

  getSnapshot(): ConnectionSnapshot {
    return { ...this.snapshot }
  }

  getDefaultAgentId(): string {
    return this.bootstrapState.defaultAgentId
  }

  getAvailableModels(): ModelChoice[] {
    return [...this.bootstrapState.availableModels]
  }

  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN && this.snapshot.connectionState === 'connected'
  }

  start(): void {
    this.stopped = false
    const settings = this.getSettings()
    if (settings.backendMode === 'cli-only') {
      this.updateSnapshot({
        backendMode: 'cli',
        configuredBackendMode: settings.backendMode,
        connectionState: 'degraded',
        gatewayUrl: settings.gatewayUrl || DEFAULT_GATEWAY_URL,
        serverVersion: null,
        error: 'CLI-only mode enabled.',
      })
      return
    }

    if (this.ws && (this.ws.readyState === WebSocket.CONNECTING || this.ws.readyState === WebSocket.OPEN)) {
      return
    }

    this.updateSnapshot({
      ...this.snapshot,
      backendMode: 'gateway',
      configuredBackendMode: settings.backendMode,
      connectionState: 'connecting',
      gatewayUrl: settings.gatewayUrl || DEFAULT_GATEWAY_URL,
      error: null,
    })

    const ws = new WebSocket(settings.gatewayUrl || DEFAULT_GATEWAY_URL, {
      maxPayload: 25 * 1024 * 1024,
    })

    this.ws = ws
    ws.on('message', (data) => this.handleMessage(String(data)))
    ws.on('error', (error) => {
      this.handleDisconnect(error instanceof Error ? error.message : String(error))
    })
    ws.on('close', (_code, reason) => {
      const reasonText = typeof reason === 'string' ? reason : Buffer.from(reason).toString('utf8')
      this.handleDisconnect(reasonText || 'Gateway disconnected.')
    })
  }

  async stop(): Promise<void> {
    this.stopped = true
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout)
      pending.reject(new Error('Gateway adapter stopped'))
    }
    this.pending.clear()
    if (this.ws) {
      this.ws.removeAllListeners()
      this.ws.close()
      this.ws = null
    }
  }

  async call<T>(method: string, params?: Record<string, unknown>): Promise<T> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Gateway is not connected.')
    }
    if (method !== 'connect' && !this.isConnected()) {
      throw new Error('Gateway is not connected.')
    }

    const id = randomUUID()
    const frame = {
      type: 'req',
      id,
      method,
      ...(params ? { params } : {}),
    }

    return await new Promise<T>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`Gateway request timed out: ${method}`))
      }, 30_000)

      this.pending.set(id, { resolve, reject, timeout })
      this.ws?.send(JSON.stringify(frame))
    })
  }

  async bootstrap(): Promise<void> {
    if (!this.isConnected()) return

    const [agentsResult, modelsResult] = await Promise.allSettled([
      this.call<{ defaultId?: string }>('agents.list', {}),
      this.call<{ models?: Array<{ id?: string; name?: string; provider?: string; reasoning?: boolean }> }>('models.list', {}),
    ])

    if (agentsResult.status === 'fulfilled') {
      this.bootstrapState.defaultAgentId = readString(agentsResult.value?.defaultId, 'main') || 'main'
    }
    if (modelsResult.status === 'fulfilled') {
      this.bootstrapState.availableModels = Array.isArray(modelsResult.value?.models)
        ? modelsResult.value.models.map((model) => ({
            id: readString(model.id),
            label: readString(model.name) || readString(model.id),
            provider: readString(model.provider) || undefined,
            reasoning: typeof model.reasoning === 'boolean' ? model.reasoning : undefined,
          })).filter((model) => model.id)
        : []
    }

    this.emit('bootstrap', {
      defaultAgentId: this.bootstrapState.defaultAgentId,
      availableModels: this.bootstrapState.availableModels,
    })
  }

  async listSessions(agentId?: string): Promise<SessionMeta[]> {
    const result = await this.call<{
      sessions?: Array<Record<string, unknown>>
    }>('sessions.list', {
      limit: 50,
      includeDerivedTitles: true,
      includeLastMessage: true,
      ...(agentId ? { agentId } : {}),
    })

    const sessions = Array.isArray(result?.sessions) ? result.sessions : []
    return sessions.map((session) => ({
      sessionId: readString(session.sessionId) || readString(session.key),
      sessionKey: readString(session.key) || undefined,
      slug: readString(session.displayName) || readString(session.label) || null,
      firstMessage: readString(session.derivedTitle) || readString(session.lastMessagePreview) || null,
      lastTimestamp: new Date(
        typeof session.updatedAt === 'number' ? session.updatedAt : Date.now(),
      ).toISOString(),
      size: typeof session.totalTokens === 'number' ? session.totalTokens : 0,
      agentId: readString(session.agentId) || null,
      model: readString(session.model) || null,
      thinkingLevel: readString(session.thinkingLevel) || null,
      verboseLevel: readString(session.verboseLevel) || null,
    }))
  }

  async loadHistory(sessionKey: string): Promise<SessionLoadMessage[]> {
    const result = await this.call<{ messages?: unknown[] }>('chat.history', {
      sessionKey,
      limit: 200,
    })
    return normalizeHistoryMessages(Array.isArray(result?.messages) ? result.messages : [])
  }

  async patchSession(sessionKey: string, patch: SessionPatchInput): Promise<SessionPatchInput> {
    const params: Record<string, unknown> = { key: sessionKey }
    if (patch.model !== undefined) params.model = patch.model
    if (patch.thinkingLevel !== undefined) params.thinkingLevel = patch.thinkingLevel
    if (patch.verboseLevel !== undefined) params.verboseLevel = patch.verboseLevel
    await this.call('sessions.patch', params)
    return patch
  }

  async listSkills(agentId?: string): Promise<SkillStatusEntry[]> {
    const result = await this.call('skills.status', agentId ? { agentId } : {})
    return normalizeSkills(result)
  }

  async installSkill(name: string, installId: string): Promise<{ ok: boolean; error?: string }> {
    try {
      await this.call('skills.install', { name, installId })
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  async updateSkill(skillKey: string, update: { enabled?: boolean; apiKey?: string; env?: Record<string, string> }): Promise<{ ok: boolean; error?: string }> {
    try {
      await this.call('skills.update', { skillKey, ...update })
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  async resolveApproval(id: string, decision: string): Promise<boolean> {
    await this.call('exec.approval.resolve', { id, decision })
    return true
  }

  async abort(sessionKey: string, runId?: string | null): Promise<boolean> {
    await this.call('chat.abort', {
      sessionKey,
      ...(runId ? { runId } : {}),
    })
    return true
  }

  async sendChat(params: {
    sessionKey: string
    message: string
    thinkingLevel?: string | null
    verboseLevel?: string | null
    deliver?: boolean
    attachments?: Array<Record<string, unknown>>
    idempotencyKey: string
  }): Promise<void> {
    await this.call('chat.send', {
      sessionKey: params.sessionKey,
      message: params.message,
      ...(params.thinkingLevel ? { thinking: params.thinkingLevel } : {}),
      ...(typeof params.deliver === 'boolean' ? { deliver: params.deliver } : {}),
      ...(params.attachments && params.attachments.length > 0 ? { attachments: params.attachments } : {}),
      idempotencyKey: params.idempotencyKey,
    })
  }

  private handleMessage(raw: string): void {
    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>
    } catch {
      return
    }

    if (parsed.type === 'event') {
      const eventName = readString(parsed.event)
      if (eventName === 'connect.challenge') {
        const nonce = readString((parsed.payload as Record<string, unknown> | undefined)?.nonce)
        if (!nonce) {
          this.handleDisconnect('Gateway connect challenge missing nonce.')
          return
        }
        this.challengeNonce = nonce
        void this.sendConnect()
        return
      }

      this.emit('gateway-event', eventName, parsed.payload)
      return
    }

    if (parsed.type === 'res') {
      const id = readString(parsed.id)
      const pending = this.pending.get(id)
      if (!pending) return

      this.pending.delete(id)
      clearTimeout(pending.timeout)

      if (parsed.ok === true) {
        pending.resolve(parsed.payload)
      } else {
        const errorRecord = (parsed.error && typeof parsed.error === 'object'
          ? parsed.error
          : {}) as Record<string, unknown>
        pending.reject(new Error(readString(errorRecord.message, 'Gateway request failed.')))
      }
    }
  }

  private async sendConnect(): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return

    const settings = this.getSettings()
    const identity = loadOrCreateDeviceIdentity()
    saveStoredDeviceIdentity(identity.deviceId, getStoredDeviceToken())

    const signedAtMs = Date.now()
    const role = 'operator'
    const scopes = ['operator.admin', 'operator.approvals', 'operator.pairing']
    const signatureToken = settings.token ?? null
    const payload = buildDeviceAuthPayloadV3({
      deviceId: identity.deviceId,
      clientId: 'openclaw-control-ui',
      clientMode: 'ui',
      role,
      scopes,
      signedAtMs,
      token: signatureToken,
      nonce: this.challengeNonce || '',
      platform: process.platform,
      deviceFamily: 'desktop',
    })

    const connectPayload = {
      minProtocol: PROTOCOL_VERSION,
      maxProtocol: PROTOCOL_VERSION,
      client: {
        id: 'openclaw-control-ui',
        displayName: 'OpenClaw Orbit',
        version: this.getAppVersion(),
        platform: process.platform,
        deviceFamily: 'desktop',
        mode: 'webchat',
        instanceId: randomUUID(),
      },
      caps: [TOOL_EVENTS_CAP],
      role,
      scopes,
      auth: {
        ...(settings.token ? { token: settings.token } : {}),
        ...(getStoredDeviceToken() ? { deviceToken: getStoredDeviceToken() } : {}),
        ...(settings.password ? { password: settings.password } : {}),
      },
      device: {
        id: identity.deviceId,
        publicKey: publicKeyRawBase64UrlFromPem(identity.publicKeyPem),
        signature: signDevicePayload(identity.privateKeyPem, payload),
        signedAt: signedAtMs,
        nonce: this.challengeNonce || '',
      },
    }

    try {
      const hello = await this.call<Record<string, unknown>>('connect', connectPayload)
      const auth = (hello.auth && typeof hello.auth === 'object' ? hello.auth : {}) as Record<string, unknown>
      if (readString(auth.deviceToken)) {
        saveStoredDeviceIdentity(identity.deviceId, readString(auth.deviceToken))
      }

      const server = (hello.server && typeof hello.server === 'object' ? hello.server : {}) as Record<string, unknown>
      this.updateSnapshot({
        backendMode: 'gateway',
        configuredBackendMode: settings.backendMode,
        connectionState: 'connected',
        gatewayUrl: settings.gatewayUrl || DEFAULT_GATEWAY_URL,
        serverVersion: readString(server.version) || null,
        error: null,
      })
      await this.bootstrap()
    } catch (error) {
      this.handleDisconnect(error instanceof Error ? error.message : String(error))
    }
  }

  private updateSnapshot(next: ConnectionSnapshot): void {
    this.snapshot = { ...next }
    this.emit('connection', this.getSnapshot())
  }

  private handleDisconnect(reason: string): void {
    if (this.ws) {
      this.ws.removeAllListeners()
      this.ws = null
    }

    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout)
      pending.reject(new Error(reason || 'Gateway disconnected.'))
    }
    this.pending.clear()

    const settings = this.getSettings()
    const canFallback = settings.backendMode === 'auto'

    this.updateSnapshot({
      backendMode: canFallback || settings.backendMode === 'cli-only' ? 'cli' : 'gateway',
      configuredBackendMode: settings.backendMode,
      connectionState: canFallback || settings.backendMode === 'cli-only' ? 'degraded' : 'disconnected',
      gatewayUrl: settings.gatewayUrl || DEFAULT_GATEWAY_URL,
      serverVersion: null,
      error: reason || 'Gateway disconnected.',
    })

    if (this.stopped || settings.backendMode === 'cli-only') return
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.start()
    }, canFallback ? 4_000 : 2_500)
  }
}

export function buildGatewayAttachmentPayload(attachments: Array<{
  type: 'image' | 'file'
  path?: string
  mimeType?: string
  fileName?: string
  content: string
}>): Array<Record<string, unknown>> {
  return attachments.map((attachment) => ({
    type: attachment.type,
    mimeType: attachment.mimeType,
    fileName: attachment.fileName,
    path: attachment.path,
    content: attachment.content,
  }))
}

export function getAssistantText(message: unknown): string {
  return extractMessageText(message)
}

export function getUsageSnapshot(payload: unknown) {
  return extractUsage(payload)
}
