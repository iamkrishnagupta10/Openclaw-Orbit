import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '../shared/types'
import type {
  Attachment,
  EnrichedError,
  GatewayConnectionSettings,
  GuidedSetupEvent,
  GuidedSetupInput,
  GuidedSetupResult,
  HealthReport,
  NormalizedEvent,
  OnboardingActionId,
  OnboardingActionResult,
  OpenClawUIStartResult,
  RunOptions,
  SessionLoadMessage,
  SessionMeta,
  SessionPatchInput,
  SkillStatusEntry,
} from '../shared/types'

export interface OpenClawUIAPI {
  start(): Promise<OpenClawUIStartResult>
  createTab(): Promise<{ tabId: string; sessionKey: string; agentId: string }>
  prompt(tabId: string, requestId: string, options: RunOptions): Promise<void>
  cancel(requestId: string): Promise<boolean>
  stopTab(tabId: string): Promise<boolean>
  retry(tabId: string, requestId: string, options: RunOptions): Promise<void>
  status(): Promise<HealthReport>
  tabHealth(): Promise<HealthReport>
  closeTab(tabId: string): Promise<void>
  selectDirectory(): Promise<string | null>
  openExternal(url: string): Promise<boolean>
  openInTerminal(sessionId: string | null, projectPath?: string): Promise<boolean>
  attachFiles(): Promise<Attachment[] | null>
  takeScreenshot(): Promise<Attachment | null>
  pasteImage(dataUrl: string): Promise<Attachment | null>
  transcribeAudio(audioBase64: string): Promise<{ error: string | null; transcript: string | null }>
  getDiagnostics(): Promise<unknown>
  respondPermission(tabId: string, questionId: string, optionId: string): Promise<boolean>
  initSession(tabId: string): void
  resetTabSession(tabId: string): void
  listSessions(agentId?: string): Promise<SessionMeta[]>
  loadSession(sessionId: string): Promise<SessionLoadMessage[]>
  getConnectionSettings(): Promise<GatewayConnectionSettings>
  saveConnectionSettings(settings: GatewayConnectionSettings): Promise<GatewayConnectionSettings>
  patchSession(tabId: string, patch: SessionPatchInput): Promise<{ ok: boolean }>
  listSkills(agentId?: string): Promise<SkillStatusEntry[]>
  installSkill(name: string, installId: string): Promise<{ ok: boolean; error?: string }>
  updateSkill(skillKey: string, update: { enabled?: boolean; apiKey?: string; env?: Record<string, string> }): Promise<{ ok: boolean; error?: string }>
  runOnboardingAction(action: OnboardingActionId): Promise<OnboardingActionResult>
  startGuidedSetup(input: GuidedSetupInput): Promise<GuidedSetupResult>
  fetchMarketplace(forceRefresh?: boolean): Promise<{ plugins: SkillStatusEntry[]; error: string | null }>
  listInstalledPlugins(): Promise<string[]>
  installPlugin(name: string, installId: string, bins?: string[]): Promise<{ ok: boolean; error?: string }>
  uninstallPlugin(skillKey: string): Promise<{ ok: boolean; error?: string }>
  setPermissionMode(mode: string): void
  getTheme(): Promise<{ isDark: boolean }>
  onThemeChange(callback: (isDark: boolean) => void): () => void
  resizeHeight(height: number): void
  setWindowWidth(width: number): void
  animateHeight(from: number, to: number, durationMs: number): Promise<void>
  minimizeWindow(): void
  hideWindow(): void
  isVisible(): Promise<boolean>
  setIgnoreMouseEvents(ignore: boolean, options?: { forward?: boolean }): void
  onEvent(callback: (tabId: string, event: NormalizedEvent) => void): () => void
  onTabStatusChange(callback: (tabId: string, newStatus: string, oldStatus: string) => void): () => void
  onError(callback: (tabId: string, error: EnrichedError) => void): () => void
  onSkillStatus(callback: (status: { name: string; state: string; error?: string; reason?: string }) => void): () => void
  onWindowShown(callback: () => void): () => void
  onGuidedSetupEvent(callback: (event: GuidedSetupEvent) => void): () => void
}

const api: OpenClawUIAPI = {
  start: () => ipcRenderer.invoke(IPC.START),
  createTab: () => ipcRenderer.invoke(IPC.CREATE_TAB),
  prompt: (tabId, requestId, options) => ipcRenderer.invoke(IPC.PROMPT, { tabId, requestId, options }),
  cancel: (requestId) => ipcRenderer.invoke(IPC.CANCEL, requestId),
  stopTab: (tabId) => ipcRenderer.invoke(IPC.STOP_TAB, tabId),
  retry: (tabId, requestId, options) => ipcRenderer.invoke(IPC.RETRY, { tabId, requestId, options }),
  status: () => ipcRenderer.invoke(IPC.STATUS),
  tabHealth: () => ipcRenderer.invoke(IPC.TAB_HEALTH),
  closeTab: (tabId) => ipcRenderer.invoke(IPC.CLOSE_TAB, tabId),
  selectDirectory: () => ipcRenderer.invoke(IPC.SELECT_DIRECTORY),
  openExternal: (url) => ipcRenderer.invoke(IPC.OPEN_EXTERNAL, url),
  openInTerminal: (sessionId, projectPath) => ipcRenderer.invoke(IPC.OPEN_IN_TERMINAL, { sessionId, projectPath }),
  attachFiles: () => ipcRenderer.invoke(IPC.ATTACH_FILES),
  takeScreenshot: () => ipcRenderer.invoke(IPC.TAKE_SCREENSHOT),
  pasteImage: (dataUrl) => ipcRenderer.invoke(IPC.PASTE_IMAGE, dataUrl),
  transcribeAudio: (audioBase64) => ipcRenderer.invoke(IPC.TRANSCRIBE_AUDIO, audioBase64),
  getDiagnostics: () => ipcRenderer.invoke(IPC.GET_DIAGNOSTICS),
  respondPermission: (tabId, questionId, optionId) =>
    ipcRenderer.invoke(IPC.RESPOND_PERMISSION, { tabId, questionId, optionId }),
  initSession: (tabId) => ipcRenderer.send(IPC.INIT_SESSION, tabId),
  resetTabSession: (tabId) => ipcRenderer.send(IPC.RESET_TAB_SESSION, tabId),
  listSessions: (agentId?: string) => ipcRenderer.invoke(IPC.LIST_SESSIONS, agentId),
  loadSession: (sessionId: string) => ipcRenderer.invoke(IPC.LOAD_SESSION, { sessionId }),
  getConnectionSettings: () => ipcRenderer.invoke(IPC.GET_CONNECTION_SETTINGS),
  saveConnectionSettings: (settings) => ipcRenderer.invoke(IPC.SAVE_CONNECTION_SETTINGS, settings),
  patchSession: (tabId, patch) => ipcRenderer.invoke(IPC.PATCH_SESSION, { tabId, patch }),
  listSkills: (agentId?: string) => ipcRenderer.invoke(IPC.LIST_SKILLS, agentId),
  installSkill: (name, installId) => ipcRenderer.invoke(IPC.INSTALL_SKILL, { name, installId }),
  updateSkill: (skillKey, update) => ipcRenderer.invoke(IPC.UPDATE_SKILL, { skillKey, update }),
  runOnboardingAction: (action) => ipcRenderer.invoke(IPC.RUN_ONBOARDING_ACTION, { action }),
  startGuidedSetup: (input) => ipcRenderer.invoke(IPC.START_GUIDED_SETUP, { input }),
  fetchMarketplace: (forceRefresh) => ipcRenderer.invoke(IPC.MARKETPLACE_FETCH, { forceRefresh }),
  listInstalledPlugins: () => ipcRenderer.invoke(IPC.MARKETPLACE_INSTALLED),
  installPlugin: (name, installId, bins) => ipcRenderer.invoke(IPC.MARKETPLACE_INSTALL, { name, installId, bins }),
  uninstallPlugin: (skillKey) => ipcRenderer.invoke(IPC.MARKETPLACE_UNINSTALL, { pluginName: skillKey }),
  setPermissionMode: (mode) => ipcRenderer.send(IPC.SET_PERMISSION_MODE, mode),
  getTheme: () => ipcRenderer.invoke(IPC.GET_THEME),
  onThemeChange: (callback) => {
    const handler = (_e: Electron.IpcRendererEvent, isDark: boolean) => callback(isDark)
    ipcRenderer.on(IPC.THEME_CHANGED, handler)
    return () => ipcRenderer.removeListener(IPC.THEME_CHANGED, handler)
  },
  resizeHeight: (height) => ipcRenderer.send(IPC.RESIZE_HEIGHT, height),
  setWindowWidth: (width) => ipcRenderer.send(IPC.SET_WINDOW_WIDTH, width),
  animateHeight: (from, to, durationMs) => ipcRenderer.invoke(IPC.ANIMATE_HEIGHT, { from, to, durationMs }),
  minimizeWindow: () => ipcRenderer.send(IPC.MINIMIZE_WINDOW),
  hideWindow: () => ipcRenderer.send(IPC.HIDE_WINDOW),
  isVisible: () => ipcRenderer.invoke(IPC.IS_VISIBLE),
  setIgnoreMouseEvents: (ignore, options) => ipcRenderer.send(IPC.SET_IGNORE_MOUSE_EVENTS, ignore, options || {}),
  onEvent: (callback) => {
    const handler = (_e: Electron.IpcRendererEvent, tabId: string, event: NormalizedEvent) => callback(tabId, event)
    ipcRenderer.on('openclaw-ui:normalized-event', handler)
    return () => ipcRenderer.removeListener('openclaw-ui:normalized-event', handler)
  },
  onTabStatusChange: (callback) => {
    const handler = (_e: Electron.IpcRendererEvent, tabId: string, newStatus: string, oldStatus: string) => callback(tabId, newStatus, oldStatus)
    ipcRenderer.on('openclaw-ui:tab-status-change', handler)
    return () => ipcRenderer.removeListener('openclaw-ui:tab-status-change', handler)
  },
  onError: (callback) => {
    const handler = (_e: Electron.IpcRendererEvent, tabId: string, error: EnrichedError) => callback(tabId, error)
    ipcRenderer.on('openclaw-ui:enriched-error', handler)
    return () => ipcRenderer.removeListener('openclaw-ui:enriched-error', handler)
  },
  onSkillStatus: (callback) => {
    const handler = (_e: Electron.IpcRendererEvent, status: { name: string; state: string; error?: string; reason?: string }) => callback(status)
    ipcRenderer.on(IPC.SKILL_STATUS, handler)
    return () => ipcRenderer.removeListener(IPC.SKILL_STATUS, handler)
  },
  onWindowShown: (callback) => {
    const handler = () => callback()
    ipcRenderer.on(IPC.WINDOW_SHOWN, handler)
    return () => ipcRenderer.removeListener(IPC.WINDOW_SHOWN, handler)
  },
  onGuidedSetupEvent: (callback) => {
    const handler = (_e: Electron.IpcRendererEvent, event: GuidedSetupEvent) => callback(event)
    ipcRenderer.on(IPC.GUIDED_SETUP_EVENT, handler)
    return () => ipcRenderer.removeListener(IPC.GUIDED_SETUP_EVENT, handler)
  },
}

contextBridge.exposeInMainWorld('openclawUI', api)
contextBridge.exposeInMainWorld('clui', api)
