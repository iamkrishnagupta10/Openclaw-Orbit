import { create } from 'zustand'
import type {
  Attachment,
  BrandingProfile,
  CatalogPlugin,
  EnrichedError,
  GatewayConnectionSettings,
  Message,
  ModelChoice,
  NormalizedEvent,
  OpenClawEnvironmentSnapshot,
  OpenClawUIStartResult,
  PluginStatus,
  TabState,
  TabStatus,
} from '../../shared/types'
import { useThemeStore } from '../theme'
import notificationSrc from '../../../resources/notification.mp3'

export const AVAILABLE_MODELS: readonly ModelChoice[] = []

interface StaticInfo {
  version: string
  projectPath: string
  homePath: string
  defaultAgentId: string
  branding: BrandingProfile
  environment: OpenClawEnvironmentSnapshot
}

interface State {
  tabs: TabState[]
  activeTabId: string
  isExpanded: boolean
  welcomeOpen: boolean
  staticInfo: StaticInfo | null
  permissionMode: 'ask' | 'auto'
  preferredModel: string | null
  connectionSettings: GatewayConnectionSettings | null
  marketplaceOpen: boolean
  marketplaceCatalog: CatalogPlugin[]
  marketplaceLoading: boolean
  marketplaceError: string | null
  marketplaceInstalledNames: string[]
  marketplacePluginStates: Record<string, PluginStatus>
  marketplaceSearch: string
  marketplaceFilter: string
  initStaticInfo: () => Promise<void>
  loadConnectionSettings: () => Promise<void>
  saveConnectionSettings: (settings: GatewayConnectionSettings) => Promise<void>
  setWelcomeOpen: (open: boolean) => void
  dismissWelcome: () => void
  setPreferredModel: (model: string | null) => Promise<void>
  setPermissionMode: (mode: 'ask' | 'auto') => void
  createTab: () => Promise<string>
  selectTab: (tabId: string) => void
  closeTab: (tabId: string) => void
  clearTab: () => void
  toggleExpanded: () => void
  toggleMarketplace: () => void
  closeMarketplace: () => void
  loadMarketplace: (forceRefresh?: boolean) => Promise<void>
  setMarketplaceSearch: (query: string) => void
  setMarketplaceFilter: (filter: string) => void
  installMarketplacePlugin: (plugin: CatalogPlugin) => Promise<void>
  uninstallMarketplacePlugin: (plugin: CatalogPlugin) => Promise<void>
  buildYourOwn: () => void
  resumeSession: (sessionId: string, title?: string) => Promise<string>
  addSystemMessage: (content: string) => void
  sendMessage: (prompt: string) => void
  respondPermission: (tabId: string, questionId: string, optionId: string) => void
  addDirectory: (dir: string) => void
  removeDirectory: (dir: string) => void
  setBaseDirectory: (dir: string) => void
  addAttachments: (attachments: Attachment[]) => void
  removeAttachment: (attachmentId: string) => void
  clearAttachments: () => void
  patchActiveSession: (patch: { model?: string | null; thinkingLevel?: string | null; verboseLevel?: string | null; deliverEnabled?: boolean }) => Promise<void>
  handleNormalizedEvent: (tabId: string, event: NormalizedEvent) => void
  handleStatusChange: (tabId: string, newStatus: string, oldStatus: string) => void
  handleError: (tabId: string, error: EnrichedError) => void
}

let msgCounter = 0
const nextMsgId = () => `msg-${++msgCounter}`
const WELCOME_STORAGE_KEY = 'openclaw-orbit.welcome.v1'

let notificationAudio: HTMLAudioElement | null = null

function getNotificationAudio(): HTMLAudioElement | null {
  if (notificationAudio) return notificationAudio
  if (typeof Audio === 'undefined') return null
  try {
    notificationAudio = new Audio(notificationSrc)
    notificationAudio.preload = 'none'
    notificationAudio.volume = 1.0
    return notificationAudio
  } catch {
    return null
  }
}

function readWelcomePreference(): boolean {
  try {
    return window.localStorage.getItem(WELCOME_STORAGE_KEY) !== 'done'
  } catch {
    return true
  }
}

function writeWelcomePreference(completed: boolean): void {
  try {
    if (completed) {
      window.localStorage.setItem(WELCOME_STORAGE_KEY, 'done')
    } else {
      window.localStorage.removeItem(WELCOME_STORAGE_KEY)
    }
  } catch {
    // ignore
  }
}

async function playNotificationIfHidden(): Promise<void> {
  if (!useThemeStore.getState().soundEnabled) return
  try {
    const visible = await window.openclawUI.isVisible()
    if (!visible) {
      const audio = getNotificationAudio()
      if (!audio) return
      audio.currentTime = 0
      audio.play().catch(() => {})
    }
  } catch {
    // ignore
  }
}

function createEmptyTab(params?: Partial<TabState>): TabState {
  return {
    id: crypto.randomUUID(),
    claudeSessionId: null,
    sessionKey: null,
    agentId: 'main',
    status: 'idle',
    activeRequestId: null,
    activeRunId: null,
    hasUnread: false,
    currentActivity: '',
    permissionQueue: [],
    permissionDenied: null,
    attachments: [],
    messages: [],
    title: 'New Tab',
    lastResult: null,
    sessionModel: null,
    sessionTools: [],
    sessionMcpServers: [],
    sessionSkills: [],
    sessionVersion: null,
    backendMode: 'gateway',
    configuredBackendMode: 'auto',
    connectionState: 'disconnected',
    gatewayUrl: null,
    deliverEnabled: false,
    thinkingLevel: null,
    verboseLevel: null,
    availableModels: [],
    degradedReason: null,
    queuedPrompts: [],
    workingDirectory: '~',
    hasChosenDirectory: false,
    additionalDirs: [],
    skills: [],
    nodes: [],
    lastUsage: null,
    ...params,
  }
}

const initialTab = createEmptyTab()

function attachmentPayloads(tab: TabState): Array<{
  type: 'image' | 'file'
  mimeType?: string
  fileName?: string
  path?: string
  content: string
}> {
  return tab.attachments.map((attachment) => {
    const content = attachment.dataUrl?.split(',')[1] || attachment.path
    return {
      type: attachment.type,
      mimeType: attachment.mimeType,
      fileName: attachment.name,
      path: attachment.path,
      content,
    }
  }).filter((attachment) => Boolean(attachment.content))
}

function prettifyProviderName(provider: string): string {
  const normalized = provider.trim().toLowerCase()
  if (normalized === 'anthropic') return 'Anthropic / Claude'
  if (normalized === 'openai') return 'OpenAI'
  if (normalized === 'google' || normalized === 'gemini') return 'Google Gemini'
  if (normalized === 'openrouter') return 'OpenRouter'
  return provider
}

function humanizeErrorText(message: string): string {
  const missingProviderMatch = message.match(/No API key found for provider "([^"]+)"/i)
  if (missingProviderMatch) {
    return `Orbit could not find a ${prettifyProviderName(missingProviderMatch[1])} API key for this setup. Reopen Easy Setup, add that key, and try again.`
  }

  if (/insufficient_quota|quota|billing/i.test(message)) {
    return 'Your AI provider rejected this request because the account does not have enough quota or billing is not active. Update that account and try again.'
  }

  if (/ECONNREFUSED|gateway is unavailable|gateway did not become ready|could not verify the local gateway/i.test(message)) {
    return 'Orbit could not reach OpenClaw on this Mac. Reopen Easy Setup or the advanced connection settings and let Orbit repair the connection.'
  }

  return message
}

function formatSystemErrorMessage(message: string, details: string[] = []): string {
  const friendly = humanizeErrorText(message)
  if (friendly !== message || details.length === 0) {
    return `Error: ${friendly}`
  }
  return `Error: ${friendly}\n\n${details.slice(-5).join('\n')}`
}

export const useSessionStore = create<State>((set, get) => ({
  tabs: [initialTab],
  activeTabId: initialTab.id,
  isExpanded: true,
  welcomeOpen: true,
  staticInfo: null,
  permissionMode: 'ask',
  preferredModel: null,
  connectionSettings: null,
  marketplaceOpen: false,
  marketplaceCatalog: [],
  marketplaceLoading: false,
  marketplaceError: null,
  marketplaceInstalledNames: [],
  marketplacePluginStates: {},
  marketplaceSearch: '',
  marketplaceFilter: 'All',

  initStaticInfo: async () => {
    const result = await window.openclawUI.start()
    const welcomeOpen = readWelcomePreference()
    set({
      welcomeOpen,
      staticInfo: {
        version: result.version,
        projectPath: result.projectPath,
        homePath: result.homePath,
        defaultAgentId: result.defaultAgentId,
        branding: result.branding,
        environment: result.environment,
      },
      tabs: get().tabs.map((tab) => ({
        ...tab,
        backendMode: result.connection.backendMode,
        configuredBackendMode: result.connection.configuredBackendMode,
        connectionState: result.connection.connectionState,
        gatewayUrl: result.connection.gatewayUrl,
        degradedReason: result.connection.error,
        availableModels: result.availableModels,
        agentId: tab.agentId || result.defaultAgentId,
      })),
    })
    await get().loadConnectionSettings()
  },

  loadConnectionSettings: async () => {
    try {
      const settings = await window.openclawUI.getConnectionSettings()
      set({ connectionSettings: settings })
    } catch {
      // ignore
    }
  },

  saveConnectionSettings: async (settings) => {
    const saved = await window.openclawUI.saveConnectionSettings(settings)
    set({ connectionSettings: saved })
  },

  setWelcomeOpen: (open) => {
    if (open) {
      writeWelcomePreference(false)
      set({ welcomeOpen: true })
      return
    }
    writeWelcomePreference(true)
    set({ welcomeOpen: false, isExpanded: true })
  },

  dismissWelcome: () => {
    writeWelcomePreference(true)
    set({ welcomeOpen: false, isExpanded: true })
  },

  setPreferredModel: async (model) => {
    set({ preferredModel: model })
    await get().patchActiveSession({ model })
  },

  setPermissionMode: (mode) => {
    set({ permissionMode: mode })
    window.openclawUI.setPermissionMode(mode)
  },

  createTab: async () => {
    const created = await window.openclawUI.createTab()
    const staticInfo = get().staticInfo
    const tab = createEmptyTab({
      id: created.tabId,
      claudeSessionId: created.sessionKey,
      sessionKey: created.sessionKey,
      agentId: created.agentId || staticInfo?.defaultAgentId || 'main',
      workingDirectory: staticInfo?.homePath || '~',
      availableModels: get().tabs.find((entry) => entry.id === get().activeTabId)?.availableModels || [],
      connectionState: get().tabs.find((entry) => entry.id === get().activeTabId)?.connectionState || 'disconnected',
      backendMode: get().tabs.find((entry) => entry.id === get().activeTabId)?.backendMode || 'gateway',
      configuredBackendMode: get().tabs.find((entry) => entry.id === get().activeTabId)?.configuredBackendMode || 'auto',
      gatewayUrl: get().tabs.find((entry) => entry.id === get().activeTabId)?.gatewayUrl || null,
    })
    set((state) => ({
      tabs: [...state.tabs, tab],
      activeTabId: tab.id,
    }))
    return tab.id
  },

  selectTab: (tabId) => {
    const state = get()
    if (tabId === state.activeTabId) {
      const willExpand = !state.isExpanded
      set((prev) => ({
        isExpanded: willExpand,
        marketplaceOpen: false,
        tabs: willExpand
          ? prev.tabs.map((tab) => (tab.id === tabId ? { ...tab, hasUnread: false } : tab))
          : prev.tabs,
      }))
      return
    }

    set((state) => ({
      activeTabId: tabId,
      marketplaceOpen: false,
      tabs: state.tabs.map((tab) => (tab.id === tabId ? { ...tab, hasUnread: false } : tab)),
    }))
  },

  closeTab: (tabId) => {
    window.openclawUI.closeTab(tabId).catch(() => {})
    set((state) => {
      const remaining = state.tabs.filter((tab) => tab.id !== tabId)
      if (remaining.length === 0) {
        const next = createEmptyTab()
        return { tabs: [next], activeTabId: next.id }
      }
      if (state.activeTabId !== tabId) {
        return { tabs: remaining }
      }
      return {
        tabs: remaining,
        activeTabId: remaining[Math.max(0, state.tabs.findIndex((tab) => tab.id === tabId) - 1)]?.id || remaining[0].id,
      }
    })
  },

  clearTab: () => {
    const activeTabId = get().activeTabId
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === activeTabId
        ? {
            ...tab,
            messages: [],
            lastResult: null,
            currentActivity: '',
            permissionQueue: [],
            permissionDenied: null,
            queuedPrompts: [],
          }
        : tab)),
    }))
  },

  toggleExpanded: () => {
    const { activeTabId, isExpanded } = get()
    const willExpand = !isExpanded
    set((state) => ({
      isExpanded: willExpand,
      marketplaceOpen: false,
      tabs: willExpand
        ? state.tabs.map((tab) => (tab.id === activeTabId ? { ...tab, hasUnread: false } : tab))
        : state.tabs,
    }))
  },

  toggleMarketplace: () => {
    const state = get()
    if (state.marketplaceOpen) {
      set({ marketplaceOpen: false })
      return
    }
    set({ isExpanded: false, marketplaceOpen: true })
    void get().loadMarketplace()
  },

  closeMarketplace: () => {
    set({ marketplaceOpen: false })
  },

  loadMarketplace: async (forceRefresh?: boolean) => {
    set({ marketplaceLoading: true, marketplaceError: null })
    try {
      // Try gateway skills first (live data)
      let skills = await window.openclawUI.listSkills().catch(() => [])

      // If gateway returned nothing, fall back to CLI catalog
      if (skills.length === 0) {
        const catalog = await window.openclawUI.fetchMarketplace(forceRefresh).catch(() => ({ plugins: [], error: null }))
        skills = catalog.plugins || []
      }

      const pluginStates: Record<string, PluginStatus> = {}
      const installedNames: string[] = []
      for (const skill of skills) {
        pluginStates[skill.id] = skill.installed ? 'installed' : skill.installable ? 'not_installed' : 'checking'
        if (skill.installed) installedNames.push(skill.skillKey)
      }
      set({
        marketplaceCatalog: skills,
        marketplaceInstalledNames: installedNames,
        marketplacePluginStates: pluginStates,
        marketplaceLoading: false,
      })
    } catch (error) {
      set({
        marketplaceCatalog: [],
        marketplaceLoading: false,
        marketplaceError: error instanceof Error ? error.message : String(error),
      })
    }
  },

  setMarketplaceSearch: (query) => {
    set({ marketplaceSearch: query })
  },

  setMarketplaceFilter: (filter) => {
    set({ marketplaceFilter: filter })
  },

  installMarketplacePlugin: async (plugin) => {
    set((state) => ({
      marketplacePluginStates: { ...state.marketplacePluginStates, [plugin.id]: 'installing' },
    }))

    const installId = plugin.installId || plugin.install?.[0]?.id || ''
    const missingBins = plugin.install?.[0]?.bins || []

    // Route through the right install path
    let result: { ok: boolean; error?: string }
    if (missingBins.length > 0) {
      // Install missing binary dependencies first, then enable the skill
      result = await window.openclawUI.installPlugin(plugin.name, installId, missingBins)
    } else if (plugin.id?.startsWith('openclaw-plugin:')) {
      // Enable/install a plugin via CLI
      result = await window.openclawUI.installPlugin(plugin.id, '')
    } else {
      // Install a skill (gateway first, CLI fallback)
      result = await window.openclawUI.installSkill(plugin.name, installId)
    }

    if (result.ok) {
      await get().loadMarketplace(true)
      return
    }
    set((state) => ({
      marketplacePluginStates: { ...state.marketplacePluginStates, [plugin.id]: 'failed' },
    }))
  },

  uninstallMarketplacePlugin: async (plugin) => {
    let result: { ok: boolean; error?: string }
    if (plugin.id?.startsWith('openclaw-plugin:')) {
      result = await window.openclawUI.uninstallPlugin(plugin.id)
    } else {
      result = await window.openclawUI.updateSkill(plugin.skillKey, { enabled: false })
    }
    if (result.ok) {
      await get().loadMarketplace(true)
    }
  },

  buildYourOwn: () => {
    set({ marketplaceOpen: false, isExpanded: true })
    setTimeout(() => {
      get().sendMessage('Help me create a simple custom helper for Orbit. Start by asking what I want it to do and guide me step by step.')
    }, 100)
  },

  resumeSession: async (sessionId, title) => {
    const tabId = await get().createTab()
    const history = await window.openclawUI.loadSession(sessionId).catch(() => [])
    const messages: Message[] = history.map((message) => ({
      id: nextMsgId(),
      role: message.role as Message['role'],
      content: message.content,
      toolName: message.toolName,
      toolStatus: message.toolName ? 'completed' : undefined,
      timestamp: message.timestamp,
    }))
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === tabId
        ? {
            ...tab,
            claudeSessionId: sessionId,
            sessionKey: sessionId,
            title: title || 'Resumed Session',
            messages,
          }
        : tab)),
      activeTabId: tabId,
      isExpanded: true,
    }))
    return tabId
  },

  addSystemMessage: (content) => {
    const activeTabId = get().activeTabId
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === activeTabId
        ? {
            ...tab,
            messages: [...tab.messages, { id: nextMsgId(), role: 'system', content, timestamp: Date.now() }],
          }
        : tab)),
    }))
  },

  sendMessage: (prompt) => {
    const state = get()
    const tab = state.tabs.find((entry) => entry.id === state.activeTabId)
    if (!tab) return
    if (tab.status === 'connecting') return

    const requestId = crypto.randomUUID()
    const isBusy = tab.status === 'running'
    const hasGatewayAttachments = tab.backendMode === 'gateway' && tab.connectionState === 'connected'
    const promptWithFallbackAttachments = !hasGatewayAttachments && tab.attachments.length > 0
      ? `${tab.attachments.map((attachment) => `[Attached ${attachment.type}: ${attachment.path}]`).join('\n')}\n\n${prompt || 'See attached files'}`
      : (prompt || 'See attached files')

    const title = tab.messages.length === 0
      ? (prompt.length > 30 ? `${prompt.slice(0, 27)}...` : prompt || 'New chat')
      : tab.title

    set((current) => ({
      tabs: current.tabs.map((entry) => {
        if (entry.id !== state.activeTabId) return entry
        if (isBusy) {
          return {
            ...entry,
            title,
            attachments: [],
            queuedPrompts: [...entry.queuedPrompts, prompt || 'See attached files'],
          }
        }
        return {
          ...entry,
          status: 'connecting',
          activeRequestId: requestId,
          currentActivity: 'Starting...',
          title,
          attachments: [],
          messages: [
            ...entry.messages,
            { id: nextMsgId(), role: 'user', content: prompt || 'See attached files', timestamp: Date.now() },
          ],
        }
      }),
    }))

    window.openclawUI.prompt(state.activeTabId, requestId, {
      prompt: promptWithFallbackAttachments,
      projectPath: tab.workingDirectory || state.staticInfo?.projectPath || '~',
      sessionKey: tab.sessionKey || undefined,
      agentId: tab.agentId,
      model: state.preferredModel || tab.sessionModel || undefined,
      thinkingLevel: tab.thinkingLevel,
      verboseLevel: tab.verboseLevel,
      deliver: tab.deliverEnabled,
      attachments: hasGatewayAttachments ? attachmentPayloads(tab) : undefined,
    }).catch((error: Error) => {
      get().handleError(state.activeTabId, {
        message: error.message,
        stderrTail: [],
        exitCode: null,
        elapsedMs: 0,
        toolCallCount: 0,
      })
    })
  },

  respondPermission: (tabId, questionId, optionId) => {
    window.openclawUI.respondPermission(tabId, questionId, optionId).catch(() => {})
    set((state) => ({
      tabs: state.tabs.map((tab) => {
        if (tab.id !== tabId) return tab
        const remaining = tab.permissionQueue.filter((entry) => entry.questionId !== questionId)
        return {
          ...tab,
          permissionQueue: remaining,
          currentActivity: remaining.length > 0
            ? `Waiting for approval: ${remaining[0].toolTitle}`
            : 'Working...',
        }
      }),
    }))
  },

  addDirectory: (dir) => {
    const activeTabId = get().activeTabId
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === activeTabId
        ? { ...tab, additionalDirs: tab.additionalDirs.includes(dir) ? tab.additionalDirs : [...tab.additionalDirs, dir] }
        : tab)),
    }))
  },

  removeDirectory: (dir) => {
    const activeTabId = get().activeTabId
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === activeTabId
        ? { ...tab, additionalDirs: tab.additionalDirs.filter((entry) => entry !== dir) }
        : tab)),
    }))
  },

  setBaseDirectory: (dir) => {
    const activeTabId = get().activeTabId
    window.openclawUI.resetTabSession(activeTabId)
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === activeTabId
        ? {
            ...tab,
            workingDirectory: dir,
            hasChosenDirectory: true,
            claudeSessionId: null,
            sessionKey: null,
            additionalDirs: [],
          }
        : tab)),
    }))
  },

  addAttachments: (attachments) => {
    const activeTabId = get().activeTabId
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === activeTabId ? { ...tab, attachments: [...tab.attachments, ...attachments] } : tab)),
    }))
  },

  removeAttachment: (attachmentId) => {
    const activeTabId = get().activeTabId
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === activeTabId ? { ...tab, attachments: tab.attachments.filter((attachment) => attachment.id !== attachmentId) } : tab)),
    }))
  },

  clearAttachments: () => {
    const activeTabId = get().activeTabId
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === activeTabId ? { ...tab, attachments: [] } : tab)),
    }))
  },

  patchActiveSession: async (patch) => {
    const activeTabId = get().activeTabId
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === activeTabId
        ? {
            ...tab,
            sessionModel: patch.model !== undefined ? patch.model || null : tab.sessionModel,
            thinkingLevel: patch.thinkingLevel !== undefined ? patch.thinkingLevel : tab.thinkingLevel,
            verboseLevel: patch.verboseLevel !== undefined ? patch.verboseLevel : tab.verboseLevel,
            deliverEnabled: patch.deliverEnabled !== undefined ? patch.deliverEnabled : tab.deliverEnabled,
          }
        : tab)),
    }))
    await window.openclawUI.patchSession(activeTabId, patch)
  },

  handleNormalizedEvent: (tabId, event) => {
    set((state) => {
      const tabs = state.tabs.map((tab) => {
        if (tab.id !== tabId) return tab
        const updated = { ...tab }

        switch (event.type) {
          case 'connection_update':
            updated.connectionState = event.state
            updated.backendMode = event.backendMode
            updated.configuredBackendMode = event.configuredBackendMode
            updated.gatewayUrl = event.gatewayUrl
            updated.degradedReason = event.error || null
            break

          case 'session_settings':
            updated.claudeSessionId = event.sessionKey
            updated.sessionKey = event.sessionKey
            updated.agentId = event.agentId
            updated.sessionModel = event.model
            updated.thinkingLevel = event.thinkingLevel
            updated.verboseLevel = event.verboseLevel
            updated.deliverEnabled = event.deliverEnabled
            updated.availableModels = event.availableModels || updated.availableModels
            break

          case 'session_init':
            updated.claudeSessionId = event.sessionId
            updated.sessionKey = event.sessionId
            updated.sessionModel = event.model
            updated.sessionTools = event.tools
            updated.sessionMcpServers = event.mcpServers
            updated.sessionSkills = event.skills
            updated.sessionVersion = event.version
            if (!event.isWarmup) {
              updated.status = 'running'
              updated.currentActivity = 'Thinking...'
            }
            break

          case 'text_chunk': {
            if (updated.status === 'connecting') updated.status = 'running'
            updated.currentActivity = 'Writing...'
            const lastMessage = updated.messages[updated.messages.length - 1]
            if (lastMessage?.role === 'assistant' && !lastMessage.toolName) {
              updated.messages = [
                ...updated.messages.slice(0, -1),
                { ...lastMessage, content: lastMessage.content + event.text },
              ]
            } else {
              updated.messages = [...updated.messages, { id: nextMsgId(), role: 'assistant', content: event.text, timestamp: Date.now() }]
            }
            break
          }

          case 'tool_call':
            updated.currentActivity = `Running ${event.toolName}...`
            updated.messages = [
              ...updated.messages,
              {
                id: nextMsgId(),
                role: 'tool',
                content: '',
                toolId: event.toolId,
                toolName: event.toolName,
                toolInput: '',
                toolStatus: 'running',
                timestamp: Date.now(),
              },
            ]
            break

          case 'tool_call_update':
            updated.messages = updated.messages.map((message) => (message.role === 'tool' && message.toolId === event.toolId
              ? { ...message, toolInput: `${message.toolInput || ''}${event.partialInput}` }
              : message))
            break

          case 'tool_call_complete':
            updated.messages = [...updated.messages]
            for (let index = updated.messages.length - 1; index >= 0; index -= 1) {
              if (updated.messages[index].role === 'tool' && updated.messages[index].toolStatus === 'running') {
                updated.messages[index] = { ...updated.messages[index], toolStatus: 'completed' }
                break
              }
            }
            break

          case 'task_complete':
            updated.status = 'completed'
            updated.activeRequestId = null
            updated.activeRunId = null
            updated.currentActivity = ''
            updated.permissionQueue = []
            updated.lastResult = {
              totalCostUsd: event.costUsd,
              durationMs: event.durationMs,
              numTurns: event.numTurns,
              usage: event.usage,
              sessionId: event.sessionId,
              backendMode: updated.backendMode,
            }
            updated.lastUsage = event.usage
            if (tabId !== state.activeTabId || !state.isExpanded) {
              updated.hasUnread = true
            }
            playNotificationIfHidden()
            break

          case 'error':
            updated.status = 'failed'
            updated.activeRequestId = null
            updated.activeRunId = null
            updated.currentActivity = ''
            updated.permissionQueue = []
            updated.permissionDenied = null
            updated.messages = [...updated.messages, { id: nextMsgId(), role: 'system', content: formatSystemErrorMessage(event.message), timestamp: Date.now() }]
            break

          case 'session_dead':
            updated.status = 'dead'
            updated.activeRequestId = null
            updated.currentActivity = ''
            updated.permissionQueue = []
            updated.messages = [
              ...updated.messages,
              { id: nextMsgId(), role: 'system', content: `Session ended unexpectedly (exit ${event.exitCode})`, timestamp: Date.now() },
            ]
            break

          case 'permission_request':
            updated.permissionQueue = [
              ...updated.permissionQueue,
              {
                questionId: event.questionId,
                toolTitle: event.toolName,
                toolDescription: event.toolDescription,
                toolInput: event.toolInput,
                options: event.options.map((option) => ({
                  optionId: option.id,
                  kind: option.kind,
                  label: option.label,
                })),
              },
            ]
            updated.currentActivity = `Waiting for approval: ${event.toolName}`
            break

          case 'skills_update':
            updated.skills = event.skills
            updated.sessionSkills = event.skills.filter((skill) => skill.enabled).map((skill) => skill.name)
            break

          case 'status':
            updated.degradedReason = event.message
            break
        }

        return updated
      })
      return { tabs }
    })
  },

  handleStatusChange: (tabId, newStatus) => {
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === tabId
        ? {
            ...tab,
            status: newStatus as TabStatus,
            ...(newStatus === 'idle' ? { currentActivity: '', permissionQueue: [], permissionDenied: null } : {}),
          }
        : tab)),
    }))
  },

  handleError: (tabId, error) => {
    set((state) => ({
      tabs: state.tabs.map((tab) => {
        if (tab.id !== tabId) return tab
        const lastMessage = tab.messages[tab.messages.length - 1]
        const alreadyHasError = lastMessage?.role === 'system' && lastMessage.content.startsWith('Error:')
        return {
          ...tab,
          status: 'failed',
          activeRequestId: null,
          activeRunId: null,
          currentActivity: '',
          permissionQueue: [],
          messages: alreadyHasError
            ? tab.messages
            : [
                ...tab.messages,
                {
                  id: nextMsgId(),
                  role: 'system',
                  content: formatSystemErrorMessage(error.message, error.stderrTail),
                  timestamp: Date.now(),
                },
              ],
        }
      }),
    }))
  },
}))
