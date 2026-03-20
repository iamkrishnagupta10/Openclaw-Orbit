export type TabStatus = 'connecting' | 'idle' | 'running' | 'completed' | 'failed' | 'dead'

export interface UsageData {
  input_tokens?: number
  output_tokens?: number
  cache_read_input_tokens?: number
  cache_creation_input_tokens?: number
  total_tokens?: number
}

export interface PermissionRequest {
  questionId: string
  toolTitle: string
  toolDescription?: string
  toolInput?: Record<string, unknown>
  options: Array<{ optionId: string; kind?: string; label: string }>
}

export interface Attachment {
  id: string
  type: 'image' | 'file'
  name: string
  path: string
  mimeType?: string
  dataUrl?: string
  size?: number
}

export interface Message {
  id: string
  role: 'user' | 'assistant' | 'tool' | 'system'
  content: string
  toolId?: string
  toolName?: string
  toolInput?: string
  toolStatus?: 'running' | 'completed' | 'error'
  timestamp: number
}

export interface RunResult {
  totalCostUsd: number
  durationMs: number
  numTurns: number
  usage: UsageData
  sessionId: string
  backendMode?: ResolvedBackendMode
}

export interface ModelChoice {
  id: string
  label: string
  provider?: string
  reasoning?: boolean
}

export type BackendMode = 'auto' | 'gateway-only' | 'cli-only'
export type ResolvedBackendMode = 'gateway' | 'cli'
export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'degraded'

export interface GatewayConnectionSettings {
  gatewayUrl: string
  backendMode: BackendMode
  token?: string
  password?: string
  deviceId?: string
}

export interface TabState {
  id: string
  claudeSessionId: string | null
  sessionKey: string | null
  agentId: string
  status: TabStatus
  activeRequestId: string | null
  activeRunId: string | null
  hasUnread: boolean
  currentActivity: string
  permissionQueue: PermissionRequest[]
  permissionDenied: { tools: Array<{ toolName: string; toolUseId: string }> } | null
  attachments: Attachment[]
  messages: Message[]
  title: string
  lastResult: RunResult | null
  sessionModel: string | null
  sessionTools: string[]
  sessionMcpServers: Array<{ name: string; status: string }>
  sessionSkills: string[]
  sessionVersion: string | null
  backendMode: ResolvedBackendMode
  configuredBackendMode: BackendMode
  connectionState: ConnectionState
  gatewayUrl: string | null
  deliverEnabled: boolean
  thinkingLevel: string | null
  verboseLevel: string | null
  availableModels: ModelChoice[]
  degradedReason?: string | null
  queuedPrompts: string[]
  workingDirectory: string
  hasChosenDirectory: boolean
  additionalDirs: string[]
  skills: SkillStatusEntry[]
  nodes: string[]
  lastUsage: UsageData | null
}

export interface SessionSettingsEvent {
  sessionKey: string
  agentId: string
  model: string | null
  thinkingLevel: string | null
  verboseLevel: string | null
  deliverEnabled: boolean
  availableModels?: ModelChoice[]
}

export type NormalizedEvent =
  | {
      type: 'connection_update'
      connected: boolean
      state: ConnectionState
      backendMode: ResolvedBackendMode
      configuredBackendMode: BackendMode
      gatewayUrl: string | null
      serverVersion?: string | null
      error?: string | null
    }
  | { type: 'session_settings' } & SessionSettingsEvent
  | { type: 'session_init'; sessionId: string; tools: string[]; model: string; mcpServers: Array<{ name: string; status: string }>; skills: string[]; version: string; isWarmup?: boolean }
  | { type: 'text_chunk'; text: string }
  | { type: 'tool_call'; toolName: string; toolId: string; index: number }
  | { type: 'tool_call_update'; toolId: string; partialInput: string }
  | { type: 'tool_call_complete'; index: number }
  | { type: 'task_update'; message: { content?: unknown[] | string } }
  | {
      type: 'task_complete'
      result: string
      costUsd: number
      durationMs: number
      numTurns: number
      usage: UsageData
      sessionId: string
      permissionDenials?: Array<{ toolName: string; toolUseId: string }>
    }
  | { type: 'error'; message: string; isError: boolean; sessionId?: string }
  | { type: 'session_dead'; exitCode: number | null; signal: string | null; stderrTail: string[] }
  | { type: 'rate_limit'; status: string; resetsAt: number; rateLimitType: string }
  | { type: 'usage'; usage: UsageData }
  | {
      type: 'permission_request'
      questionId: string
      toolName: string
      toolDescription?: string
      toolInput?: Record<string, unknown>
      options: Array<{ id: string; label: string; kind?: string }>
    }
  | { type: 'skills_update'; skills: SkillStatusEntry[] }
  | { type: 'status'; message: string }

export interface RunOptions {
  prompt: string
  projectPath: string
  sessionId?: string
  sessionKey?: string
  agentId?: string
  model?: string
  thinkingLevel?: string | null
  verboseLevel?: string | null
  deliver?: boolean
  attachments?: Array<{
    type: 'image' | 'file'
    mimeType?: string
    fileName?: string
    content: string
    path?: string
  }>
  addDirs?: string[]
}

export interface TabRegistryEntry {
  tabId: string
  claudeSessionId: string | null
  sessionKey: string | null
  agentId: string
  status: TabStatus
  activeRequestId: string | null
  activeRunId: string | null
  runPid: number | null
  createdAt: number
  lastActivityAt: number
  promptCount: number
  backendMode?: ResolvedBackendMode
  connectionState?: ConnectionState
}

export interface HealthReport {
  tabs: Array<{
    tabId: string
    status: TabStatus
    activeRequestId: string | null
    claudeSessionId: string | null
    sessionKey?: string | null
    agentId?: string
    alive: boolean
  }>
  queueDepth: number
  backendMode?: ResolvedBackendMode
  configuredBackendMode?: BackendMode
  connectionState?: ConnectionState
  gatewayUrl?: string | null
  serverVersion?: string | null
  error?: string | null
}

export interface EnrichedError {
  message: string
  stderrTail: string[]
  stdoutTail?: string[]
  exitCode: number | null
  elapsedMs: number
  toolCallCount: number
  sawPermissionRequest?: boolean
  permissionDenials?: Array<{ tool_name: string; tool_use_id: string }>
}

export interface SessionMeta {
  sessionId: string
  sessionKey?: string
  slug: string | null
  firstMessage: string | null
  lastTimestamp: string
  size: number
  agentId?: string | null
  model?: string | null
  thinkingLevel?: string | null
  verboseLevel?: string | null
}

export interface SessionLoadMessage {
  role: string
  content: string
  toolName?: string
  timestamp: number
  raw?: unknown
}

export type PluginStatus = 'not_installed' | 'checking' | 'installing' | 'installed' | 'failed'
export type SkillActionState = 'idle' | PluginStatus

export interface SkillStatusEntry {
  id: string
  key: string
  skillKey: string
  name: string
  description: string
  enabled: boolean
  installed: boolean
  eligible: boolean
  installable: boolean
  category?: string
  installId?: string
  version?: string
  author?: string
  tags?: string[]
  hasApiKey?: boolean
  requiresApiKey?: boolean
  missingRequirements?: string[]
  source?: string
  homepage?: string
  bundled?: boolean
  blockedByAllowlist?: boolean
  disabled?: boolean
  configChecks?: Array<{ path?: string; ok?: boolean; label?: string; message?: string }>
  install?: Array<{ id: string; kind: string; label: string; bins: string[] }>
}

export interface SkillStatusReport {
  skills: SkillStatusEntry[]
  generatedAtMs: number
}

export type CatalogPlugin = SkillStatusEntry

export interface ConnectionSnapshot {
  backendMode: ResolvedBackendMode
  configuredBackendMode: BackendMode
  connectionState: ConnectionState
  gatewayUrl: string | null
  serverVersion: string | null
  error: string | null
}

export interface BrandingProfile {
  productName: string
  tagline: string
  authorName: string
  companyName: string
}

export interface OpenClawEnvironmentSnapshot {
  machineName: string
  cliInstalled: boolean
  cliPath: string | null
  cliVersion: string | null
  cliInstallSource: string | null
  brewInstalled: boolean
  brewPath: string | null
  npmInstalled: boolean
  npmPath: string | null
  configPath: string
  hasConfig: boolean
  workspacePath: string
  hasWorkspace: boolean
  needsOnboarding: boolean
  gatewayUrl: string | null
  gatewayReachable: boolean
  gatewayError: string | null
  gatewayServiceInstalled: boolean
  gatewayServiceStatus: string | null
  defaultAgentId: string | null
  defaultModel: string | null
  bootstrapPending: boolean
  latestVersion: string | null
  installCommand: string
  onboardCommand: string
  configureCommand: string
  gatewayStartCommand: string
  docsUrl: string
  onboardDocsUrl: string
  configureDocsUrl: string
  gatewayDocsUrl: string
}

export type OnboardingActionId =
  | 'install_cli'
  | 'setup_openclaw'
  | 'run_onboard'
  | 'configure_models_skills'
  | 'fix_gateway'

export interface OnboardingActionResult {
  ok: boolean
  message: string
  launchedTerminal?: boolean
}

export type GuidedSetupPersona = 'coder' | 'student' | 'researcher' | 'operator' | 'founder' | 'general'
export type GuidedSetupInstallMethod = 'brew' | 'npm'
export type GuidedSetupAuthChoice =
  | 'skip'
  | 'apiKey'
  | 'anthropic-setup-token'
  | 'openai-api-key'
  | 'openrouter-api-key'
  | 'gemini-api-key'
  | 'ai-gateway-api-key'
  | 'moonshot-api-key'

export interface GuidedSetupInput {
  persona: GuidedSetupPersona
  installMethod?: GuidedSetupInstallMethod
  workspacePath: string
  mode: 'local' | 'remote'
  nodeManager: 'npm' | 'pnpm' | 'bun'
  installDaemon: boolean
  installRecommendedSkills?: boolean
  createStarterAutomations?: boolean
  skipChannels?: boolean
  skipHealthChecks?: boolean
  local?: {
    authChoice: GuidedSetupAuthChoice
    secret?: string
    gatewayAuth: 'token' | 'password'
    gatewayPassword?: string
    gatewayPort: number
    gatewayBind: 'loopback' | 'lan' | 'tailnet' | 'auto'
    gatewayToken?: string
  }
  remote?: {
    url: string
    token?: string
  }
}

export interface GuidedSetupEvent {
  runId: string
  phase: 'install-cli' | 'configure' | 'connect' | 'finalize'
  level: 'info' | 'success' | 'error'
  message: string
}

export interface GuidedSetupResult {
  ok: boolean
  runId: string
  message: string
  logs?: string[]
  summary?: string[]
  installedSkills?: string[]
  createdAutomations?: string[]
  selectedDefaultModel?: string
  environment: OpenClawEnvironmentSnapshot
  connectionSettings: GatewayConnectionSettings
}

export interface OpenClawUIStartResult {
  version: string
  homePath: string
  projectPath: string
  connection: ConnectionSnapshot
  defaultAgentId: string
  availableModels: ModelChoice[]
  branding: BrandingProfile
  environment: OpenClawEnvironmentSnapshot
}

export interface SessionPatchInput {
  model?: string | null
  thinkingLevel?: string | null
  verboseLevel?: string | null
  deliverEnabled?: boolean
}

export const IPC = {
  START: 'openclaw-ui:start',
  CREATE_TAB: 'openclaw-ui:create-tab',
  PROMPT: 'openclaw-ui:prompt',
  CANCEL: 'openclaw-ui:cancel',
  STOP_TAB: 'openclaw-ui:stop-tab',
  RETRY: 'openclaw-ui:retry',
  STATUS: 'openclaw-ui:status',
  TAB_HEALTH: 'openclaw-ui:tab-health',
  CLOSE_TAB: 'openclaw-ui:close-tab',
  SELECT_DIRECTORY: 'openclaw-ui:select-directory',
  OPEN_EXTERNAL: 'openclaw-ui:open-external',
  OPEN_IN_TERMINAL: 'openclaw-ui:open-in-terminal',
  ATTACH_FILES: 'openclaw-ui:attach-files',
  TAKE_SCREENSHOT: 'openclaw-ui:take-screenshot',
  TRANSCRIBE_AUDIO: 'openclaw-ui:transcribe-audio',
  PASTE_IMAGE: 'openclaw-ui:paste-image',
  GET_DIAGNOSTICS: 'openclaw-ui:get-diagnostics',
  RESPOND_PERMISSION: 'openclaw-ui:respond-permission',
  INIT_SESSION: 'openclaw-ui:init-session',
  RESET_TAB_SESSION: 'openclaw-ui:reset-tab-session',
  ANIMATE_HEIGHT: 'openclaw-ui:animate-height',
  LIST_SESSIONS: 'openclaw-ui:list-sessions',
  LOAD_SESSION: 'openclaw-ui:load-session',
  GET_CONNECTION_SETTINGS: 'openclaw-ui:get-connection-settings',
  SAVE_CONNECTION_SETTINGS: 'openclaw-ui:save-connection-settings',
  PATCH_SESSION: 'openclaw-ui:patch-session',
  LIST_SKILLS: 'openclaw-ui:list-skills',
  INSTALL_SKILL: 'openclaw-ui:install-skill',
  UPDATE_SKILL: 'openclaw-ui:update-skill',
  RUN_ONBOARDING_ACTION: 'openclaw-ui:run-onboarding-action',
  START_GUIDED_SETUP: 'openclaw-ui:start-guided-setup',
  GUIDED_SETUP_EVENT: 'openclaw-ui:guided-setup-event',
  GET_THEME: 'openclaw-ui:get-theme',
  THEME_CHANGED: 'openclaw-ui:theme-changed',
  RESIZE_HEIGHT: 'openclaw-ui:resize-height',
  SET_WINDOW_WIDTH: 'openclaw-ui:set-window-width',
  MINIMIZE_WINDOW: 'openclaw-ui:minimize-window',
  HIDE_WINDOW: 'openclaw-ui:hide-window',
  WINDOW_SHOWN: 'openclaw-ui:window-shown',
  SET_IGNORE_MOUSE_EVENTS: 'openclaw-ui:set-ignore-mouse-events',
  IS_VISIBLE: 'openclaw-ui:is-visible',
  MARKETPLACE_FETCH: 'openclaw-ui:skills-fetch',
  MARKETPLACE_INSTALLED: 'openclaw-ui:skills-installed',
  MARKETPLACE_INSTALL: 'openclaw-ui:skills-install',
  MARKETPLACE_UNINSTALL: 'openclaw-ui:skills-uninstall',
  SET_PERMISSION_MODE: 'openclaw-ui:set-permission-mode',
  SKILL_STATUS: 'openclaw-ui:skill-status',
  STREAM_EVENT: 'clui:stream-event',
  RUN_COMPLETE: 'clui:run-complete',
  RUN_ERROR: 'clui:run-error',
} as const
