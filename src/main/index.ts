import { app, BrowserWindow, ipcMain, dialog, screen, nativeTheme, shell, globalShortcut, Tray, Menu } from 'electron'
import { join } from 'path'
import { homedir } from 'os'
import { ControlPlane } from './openclaw/control-plane'
import { getOpenClawEnvironmentSnapshot } from './openclaw/environment'
import { runGuidedSetup } from './openclaw/guided-setup'
import { getConnectionSettings, getConnectionSettingsWithSecrets, saveConnectionSettings } from './openclaw/settings'
import { log as _log, LOG_FILE, flushLogs } from './logger'
import { getShellEnv } from './openclaw/shell-env'
import { IPC } from '../shared/types'
import type {
  GatewayConnectionSettings,
  GuidedSetupEvent,
  GuidedSetupInput,
  GuidedSetupResult,
  OnboardingActionId,
  OnboardingActionResult,
  EnrichedError,
  NormalizedEvent,
  RunOptions,
  SessionPatchInput,
} from '../shared/types'

// Allow GPU acceleration — the black window issue was caused by transparent+GPU
// interaction, which is now fixed by using a proper background color.

// Enrich process.env.PATH early — macOS .app bundles don't inherit the user's
// login shell PATH, so Homebrew/nvm/etc. binaries would be missing.
import { getLoginShellPath } from './openclaw/shell-env'
process.env.PATH = getLoginShellPath()

const DEBUG_MODE = process.env.CLUI_DEBUG === '1'
const SPACES_DEBUG = DEBUG_MODE || process.env.CLUI_SPACES_DEBUG === '1'

function log(msg: string): void {
  _log('main', msg)
}

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let screenshotCounter = 0
let guidedSetupBusy = false
const USE_DEV_RENDERER = !app.isPackaged && Boolean(process.env.ELECTRON_RENDERER_URL)

function resolveResourcePath(filename: string): string {
  if (app.isPackaged) {
    return join(process.resourcesPath, 'app', 'resources', filename)
  }
  return join(__dirname, '../../resources', filename)
}

const BRANDING = {
  productName: 'OpenClaw Orbit',
  tagline: 'The floating command deck for OpenClaw',
  authorName: 'Krishna Gupta',
  companyName: 'Misty Interactive Studios Inc',
} as const

const controlPlane = new ControlPlane(app.getVersion())

// Keep native width fixed to avoid renderer animation vs setBounds race.
// The UI itself still launches in compact mode; extra width is transparent/click-through.
const BAR_WIDTH = 1040
const PILL_HEIGHT = 720  // Fixed native window height — extra room for expanded UI + shadow buffers
const PILL_BOTTOM_MARGIN = 24
let toggleSequence = 0

// ─── Broadcast to renderer ───

function broadcast(channel: string, ...args: unknown[]): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, ...args)
  }
}

function escapeForAppleScript(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function quoteShellPath(value: string): string {
  return value.includes(' ') ? `"${value.replace(/"/g, '\\"')}"` : value
}

function getOpenClawBinary(): string {
  return getOpenClawEnvironmentSnapshot(getConnectionSettings().gatewayUrl).cliPath || 'openclaw'
}

function openCommandInTerminal(command: string, cwd = process.cwd()): boolean {
  const { execFileSync } = require('child_process')
  const terminalCommand = escapeForAppleScript(`cd "${cwd}" && ${command}`)
  const script = `tell application "Terminal"
  activate
  do script "${terminalCommand}"
end tell`

  try {
    execFileSync('/usr/bin/osascript', ['-e', script], { stdio: 'ignore' })
    log(`Opened Terminal for command: ${command}`)
    return true
  } catch (error) {
    log(`Failed to open Terminal command: ${error}`)
    return false
  }
}

async function runOpenClawCommand(args: string[]): Promise<OnboardingActionResult> {
  const { execFile } = require('child_process')
  const binary = getOpenClawBinary()

  return await new Promise((resolve) => {
    execFile(binary, args, { cwd: process.cwd(), timeout: 45000, env: getShellEnv() }, async (error: Error | null, stdout: string, stderr: string) => {
      if (error) {
        resolve({
          ok: false,
          message: stderr?.trim() || error.message,
        })
        return
      }
      await controlPlane.refreshConnection().catch(() => {})
      resolve({
        ok: true,
        message: stdout?.trim() || `Completed: openclaw ${args.join(' ')}`,
      })
    })
  })
}

function snapshotWindowState(reason: string): void {
  if (!SPACES_DEBUG) return
  if (!mainWindow || mainWindow.isDestroyed()) {
    log(`[spaces] ${reason} window=none`)
    return
  }

  const b = mainWindow.getBounds()
  const cursor = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(cursor)
  const visibleOnAll = mainWindow.isVisibleOnAllWorkspaces()
  const wcFocused = mainWindow.webContents.isFocused()

  log(
    `[spaces] ${reason} ` +
    `vis=${mainWindow.isVisible()} focused=${mainWindow.isFocused()} wcFocused=${wcFocused} ` +
    `alwaysOnTop=${mainWindow.isAlwaysOnTop()} allWs=${visibleOnAll} ` +
    `bounds=(${b.x},${b.y},${b.width}x${b.height}) ` +
    `cursor=(${cursor.x},${cursor.y}) display=${display.id} ` +
    `workArea=(${display.workArea.x},${display.workArea.y},${display.workArea.width}x${display.workArea.height})`
  )
}

function scheduleToggleSnapshots(toggleId: number, phase: 'show' | 'hide'): void {
  if (!SPACES_DEBUG) return
  const probes = [0, 100, 400, 1200]
  for (const delay of probes) {
    setTimeout(() => {
      snapshotWindowState(`toggle#${toggleId} ${phase} +${delay}ms`)
    }, delay)
  }
}

function showMainWindow(source = 'unknown'): void {
  if (!mainWindow || mainWindow.isDestroyed()) return

  if (SPACES_DEBUG) {
    log(`[window] show source=${source}`)
    snapshotWindowState(`show ${source} pre`)
  }

  // Position on the display where the cursor currently is
  const cursor = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(cursor)
  const { width: sw, height: sh } = display.workAreaSize
  const { x: dx, y: dy } = display.workArea
  mainWindow.setBounds({
    x: dx + Math.round((sw - BAR_WIDTH) / 2),
    y: dy + sh - PILL_HEIGHT - PILL_BOTTOM_MARGIN,
    width: BAR_WIDTH,
    height: PILL_HEIGHT,
  })

  mainWindow.show()
  mainWindow.setAlwaysOnTop(true, 'screen-saver')
  broadcast(IPC.WINDOW_SHOWN)

  if (SPACES_DEBUG) {
    snapshotWindowState(`show ${source} post`)
  }
}

function loadRendererRecoveryPage(reason: string): void {
  if (!mainWindow || mainWindow.isDestroyed()) return

  const html = `
    <!doctype html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>OpenClaw Orbit Recovery</title>
        <style>
          :root {
            color-scheme: dark;
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
          }
          body {
            margin: 0;
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
            background: #111111;
            color: #f4efe8;
            padding: 24px;
          }
          .card {
            max-width: 720px;
            width: 100%;
            border-radius: 22px;
            border: 1px solid rgba(217, 119, 87, 0.28);
            background: rgba(29, 27, 25, 0.98);
            box-shadow: 0 24px 60px rgba(0, 0, 0, 0.38);
            padding: 28px;
          }
          .eyebrow {
            font-size: 12px;
            font-weight: 700;
            letter-spacing: 0.12em;
            text-transform: uppercase;
            color: #d97757;
          }
          h1 {
            margin: 10px 0 0;
            font-size: 34px;
            line-height: 1.05;
          }
          p {
            margin: 14px 0 0;
            font-size: 16px;
            line-height: 1.65;
            color: rgba(244, 239, 232, 0.82);
          }
          code {
            display: block;
            margin-top: 16px;
            padding: 14px 16px;
            border-radius: 16px;
            background: rgba(255, 255, 255, 0.04);
            color: #f3b39b;
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            white-space: pre-wrap;
            word-break: break-word;
          }
        </style>
      </head>
      <body>
        <main class="card">
          <div class="eyebrow">OpenClaw Orbit Recovery</div>
          <h1>Orbit hit a display crash and recovered the window.</h1>
          <p>
            The main interface crashed before it could render, so Orbit switched to a safe recovery page instead of leaving you on a black screen.
            Relaunch the app after updating to the latest build if this keeps happening.
          </p>
          <code>${reason.replace(/[<>&]/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[ch] || ch))}</code>
          <p>Diagnostic log: ${LOG_FILE}</p>
        </main>
      </body>
    </html>
  `

  mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch((error) => {
    log(`failed to load renderer recovery page: ${error}`)
  })
  showMainWindow('renderer-recovery')
}


// ─── Wire ControlPlane events → renderer ───

controlPlane.on('event', (tabId: string, event: NormalizedEvent) => {
  broadcast('openclaw-ui:normalized-event', tabId, event)
})

controlPlane.on('tab-status-change', (tabId: string, newStatus: string, oldStatus: string) => {
  broadcast('openclaw-ui:tab-status-change', tabId, newStatus, oldStatus)
})

controlPlane.on('error', (tabId: string, error: EnrichedError) => {
  broadcast('openclaw-ui:enriched-error', tabId, error)
})

// ─── Window Creation ───

function createWindow(): void {
  const cursor = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(cursor)
  const { width: screenWidth, height: screenHeight } = display.workAreaSize
  const { x: dx, y: dy } = display.workArea

  const x = dx + Math.round((screenWidth - BAR_WIDTH) / 2)
  const y = dy + screenHeight - PILL_HEIGHT - PILL_BOTTOM_MARGIN

  mainWindow = new BrowserWindow({
    width: BAR_WIDTH,
    height: PILL_HEIGHT,
    x,
    y,
    ...(process.platform === 'darwin' ? { type: 'panel' as const } : {}),  // NSPanel — non-activating, joins all spaces
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    roundedCorners: true,
    backgroundColor: '#00000000',
    show: false,
    icon: resolveResourcePath('icon.icns'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  // Belt-and-suspenders: panel already joins all spaces and floats,
  // but explicit flags ensure correct behavior on older Electron builds.
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  mainWindow.setAlwaysOnTop(true, 'screen-saver')

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
    // Enable OS-level click-through for transparent regions.
    // { forward: true } ensures mousemove events still reach the renderer
    // so it can toggle click-through off when cursor enters interactive UI.
    mainWindow?.setIgnoreMouseEvents(true, { forward: true })
    if (USE_DEV_RENDERER) {
      mainWindow?.webContents.openDevTools({ mode: 'detach' })
    }
  })

  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    log(`renderer console level=${level} source=${sourceId}:${line} ${message}`)
  })

  mainWindow.webContents.on('preload-error', (_event, path, error) => {
    log(`preload error path=${path} error=${error}`)
  })

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    log(`renderer process gone reason=${details.reason} exitCode=${details.exitCode}`)
    loadRendererRecoveryPage(`Renderer process crashed.\nReason: ${details.reason}\nExit code: ${details.exitCode}`)
  })

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    log(`renderer did-fail-load code=${errorCode} url=${validatedURL} error=${errorDescription}`)
  })

  // Hide on close instead of quitting (tray app behavior)
  let forceQuit = false
  app.on('before-quit', () => { forceQuit = true })
  mainWindow.on('close', (e) => {
    if (!forceQuit) {
      e.preventDefault()
      mainWindow?.hide()
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  if (USE_DEV_RENDERER) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// ─── Resize ───
// Fixed-height mode: ignore renderer resize events to prevent jank.
// The native window stays at PILL_HEIGHT; all expand/collapse happens inside the renderer.

ipcMain.on(IPC.RESIZE_HEIGHT, () => {
  // No-op — fixed height window, no dynamic resize
})

ipcMain.on(IPC.SET_WINDOW_WIDTH, () => {
  // No-op — native width is fixed to keep expand/collapse animation smooth.
})

ipcMain.handle(IPC.ANIMATE_HEIGHT, () => {
  // No-op — kept for API compat, animation handled purely in renderer
})

ipcMain.on(IPC.MINIMIZE_WINDOW, () => {
  mainWindow?.minimize()
})

ipcMain.on(IPC.HIDE_WINDOW, () => {
  mainWindow?.hide()
})

ipcMain.handle(IPC.IS_VISIBLE, () => {
  return mainWindow?.isVisible() ?? false
})

ipcMain.on(IPC.SET_IGNORE_MOUSE_EVENTS, (event, ignore: boolean, options?: { forward?: boolean }) => {
  const win = BrowserWindow.fromWebContents(event.sender)
  if (win && !win.isDestroyed()) {
    win.setIgnoreMouseEvents(ignore, options || {})
  }
})

// ─── IPC Handlers (typed, strict) ───

ipcMain.handle(IPC.START, async () => {
  log('IPC START — fetching OpenClaw runtime info')
  const { execSync } = require('child_process')

  let version = 'unknown'
  try {
    version = execSync('openclaw --version', { encoding: 'utf-8', timeout: 5000, env: getShellEnv() }).trim()
  } catch {}

  const health = controlPlane.getHealth()
  const environment = getOpenClawEnvironmentSnapshot(health.gatewayUrl || getConnectionSettings().gatewayUrl)
  setTimeout(() => {
    try {
      controlPlane.ensureStarted()
    } catch (error) {
      log(`failed to start control plane after initial renderer paint: ${error}`)
    }
  }, 120)
  return {
    version,
    projectPath: process.cwd(),
    homePath: require('os').homedir(),
    defaultAgentId: controlPlane.getDefaultAgentId(),
    availableModels: controlPlane.getAvailableModels(),
    branding: BRANDING,
    environment,
    connection: {
      backendMode: health.backendMode || 'gateway',
      configuredBackendMode: health.configuredBackendMode || getConnectionSettings().backendMode,
      connectionState: health.connectionState || 'disconnected',
      gatewayUrl: health.gatewayUrl || getConnectionSettings().gatewayUrl,
      serverVersion: health.serverVersion || null,
      error: health.error || null,
    },
  }
})

ipcMain.handle(IPC.CREATE_TAB, () => {
  const tab = controlPlane.createTab()
  log(`IPC CREATE_TAB → ${tab.tabId}`)
  return tab
})

ipcMain.on(IPC.INIT_SESSION, (_event, tabId: string) => {
  log(`IPC INIT_SESSION: ${tabId}`)
  controlPlane.initSession(tabId)
})

ipcMain.on(IPC.RESET_TAB_SESSION, (_event, tabId: string) => {
  log(`IPC RESET_TAB_SESSION: ${tabId}`)
  controlPlane.resetTabSession(tabId)
})

ipcMain.handle(IPC.PROMPT, async (_event, { tabId, requestId, options }: { tabId: string; requestId: string; options: RunOptions }) => {
  if (DEBUG_MODE) {
    log(`IPC PROMPT: tab=${tabId} req=${requestId} prompt="${options.prompt.substring(0, 100)}"`)
  } else {
    log(`IPC PROMPT: tab=${tabId} req=${requestId}`)
  }

  if (!tabId) {
    throw new Error('No tabId provided — prompt rejected')
  }
  if (!requestId) {
    throw new Error('No requestId provided — prompt rejected')
  }

  try {
    await controlPlane.submitPrompt(tabId, requestId, options)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    log(`PROMPT error: ${msg}`)
    throw err
  }
})

ipcMain.handle(IPC.CANCEL, (_event, requestId: string) => {
  log(`IPC CANCEL: ${requestId}`)
  return controlPlane.cancel(requestId)
})

ipcMain.handle(IPC.STOP_TAB, (_event, tabId: string) => {
  log(`IPC STOP_TAB: ${tabId}`)
  return controlPlane.cancelTab(tabId)
})

ipcMain.handle(IPC.RETRY, async (_event, { tabId, requestId, options }: { tabId: string; requestId: string; options: RunOptions }) => {
  log(`IPC RETRY: tab=${tabId} req=${requestId}`)
  return controlPlane.retry(tabId, requestId, options)
})

ipcMain.handle(IPC.STATUS, () => {
  return controlPlane.getHealth()
})

ipcMain.handle(IPC.TAB_HEALTH, () => {
  return controlPlane.getHealth()
})

ipcMain.handle(IPC.CLOSE_TAB, (_event, tabId: string) => {
  log(`IPC CLOSE_TAB: ${tabId}`)
  controlPlane.closeTab(tabId)
})

ipcMain.on(IPC.SET_PERMISSION_MODE, (_event, mode: string) => {
  if (mode !== 'ask' && mode !== 'auto') {
    log(`IPC SET_PERMISSION_MODE: invalid mode "${mode}" — ignoring`)
    return
  }
  log(`IPC SET_PERMISSION_MODE: ${mode}`)
  controlPlane.setPermissionMode(mode)
})

ipcMain.handle(IPC.RESPOND_PERMISSION, (_event, { tabId, questionId, optionId }: { tabId: string; questionId: string; optionId: string }) => {
  log(`IPC RESPOND_PERMISSION: tab=${tabId} question=${questionId} option=${optionId}`)
  return controlPlane.respondToPermission(tabId, questionId, optionId)
})

ipcMain.handle(IPC.LIST_SESSIONS, async (_e, projectPath?: string) => {
  log(`IPC LIST_SESSIONS${projectPath ? ` (ignored path=${projectPath})` : ''}`)
  try {
    return await controlPlane.listSessions()
  } catch (err) {
    log(`LIST_SESSIONS error: ${err}`)
    return []
  }
})

ipcMain.handle(IPC.LOAD_SESSION, async (_e, arg: { sessionId: string; projectPath?: string } | string) => {
  const sessionId = typeof arg === 'string' ? arg : arg.sessionId
  log(`IPC LOAD_SESSION ${sessionId}`)
  try {
    return await controlPlane.loadSession(sessionId)
  } catch (err) {
    log(`LOAD_SESSION error: ${err}`)
    return []
  }
})

ipcMain.handle(IPC.GET_CONNECTION_SETTINGS, () => {
  return getConnectionSettings()
})

ipcMain.handle(IPC.SAVE_CONNECTION_SETTINGS, async (_event, next: GatewayConnectionSettings) => {
  const saved = saveConnectionSettings(next)
  await controlPlane.refreshConnection()
  return saved
})

ipcMain.handle(IPC.PATCH_SESSION, async (_event, { tabId, patch }: { tabId: string; patch: SessionPatchInput }) => {
  log(`IPC PATCH_SESSION: tab=${tabId}`)
  await controlPlane.patchSession(tabId, patch)
  return { ok: true }
})

ipcMain.handle(IPC.SELECT_DIRECTORY, async () => {
  if (!mainWindow) return null
  // macOS: activate app so unparented dialog appears on top (not behind other apps).
  // Unparented avoids modal dimming on the transparent overlay.
  // Activation is fine here — user is actively interacting with CLUI.
  if (process.platform === 'darwin') app.focus()
  const options = { properties: ['openDirectory'] as const }
  const result = process.platform === 'darwin'
    ? await dialog.showOpenDialog(options)
    : await dialog.showOpenDialog(mainWindow, options)
  return result.canceled ? null : result.filePaths[0]
})

ipcMain.handle(IPC.OPEN_EXTERNAL, async (_event, url: string) => {
  try {
    // Only allow http(s) links from markdown content.
    if (!/^https?:\/\//i.test(url)) return false
    await shell.openExternal(url)
    return true
  } catch {
    return false
  }
})

ipcMain.handle(IPC.ATTACH_FILES, async () => {
  if (!mainWindow) return null
  // macOS: activate app so unparented dialog appears on top
  if (process.platform === 'darwin') app.focus()
  const options = {
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'All Files', extensions: ['*'] },
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'] },
      { name: 'Code', extensions: ['ts', 'tsx', 'js', 'jsx', 'py', 'rs', 'go', 'md', 'json', 'yaml', 'toml'] },
    ],
  }
  const result = process.platform === 'darwin'
    ? await dialog.showOpenDialog(options)
    : await dialog.showOpenDialog(mainWindow, options)
  if (result.canceled || result.filePaths.length === 0) return null

  const { basename, extname } = require('path')
  const { readFileSync, statSync } = require('fs')

  const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'])
  const mimeMap: Record<string, string> = {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
    '.pdf': 'application/pdf', '.txt': 'text/plain', '.md': 'text/markdown',
    '.json': 'application/json', '.yaml': 'text/yaml', '.toml': 'text/toml',
  }

  return result.filePaths.map((fp: string) => {
    const ext = extname(fp).toLowerCase()
    const mime = mimeMap[ext] || 'application/octet-stream'
    const stat = statSync(fp)
    let dataUrl: string | undefined

    // Generate preview data URL for images (max 2MB to keep IPC fast)
    if (IMAGE_EXTS.has(ext) && stat.size < 2 * 1024 * 1024) {
      try {
        const buf = readFileSync(fp)
        dataUrl = `data:${mime};base64,${buf.toString('base64')}`
      } catch {}
    }

    return {
      id: crypto.randomUUID(),
      type: IMAGE_EXTS.has(ext) ? 'image' : 'file',
      name: basename(fp),
      path: fp,
      mimeType: mime,
      dataUrl,
      size: stat.size,
    }
  })
})

ipcMain.handle(IPC.TAKE_SCREENSHOT, async () => {
  if (!mainWindow) return null

  if (SPACES_DEBUG) snapshotWindowState('screenshot pre-hide')
  mainWindow.hide()
  await new Promise((r) => setTimeout(r, 300))

  try {
    const { execSync } = require('child_process')
    const { join } = require('path')
    const { tmpdir } = require('os')
    const { readFileSync, existsSync } = require('fs')

    const timestamp = Date.now()
    const screenshotPath = join(tmpdir(), `clui-screenshot-${timestamp}.png`)

    execSync(`/usr/sbin/screencapture -i "${screenshotPath}"`, {
      timeout: 30000,
      stdio: 'ignore',
    })

    if (!existsSync(screenshotPath)) {
      return null
    }

    // Return structured attachment with data URL preview
    const buf = readFileSync(screenshotPath)
    return {
      id: crypto.randomUUID(),
      type: 'image',
      name: `screenshot ${++screenshotCounter}.png`,
      path: screenshotPath,
      mimeType: 'image/png',
      dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
      size: buf.length,
    }
  } catch {
    return null
  } finally {
    if (mainWindow) {
      showMainWindow('screenshot-restore')
    }
    if (SPACES_DEBUG) {
      log('[spaces] screenshot restore show+focus')
      snapshotWindowState('screenshot restore immediate')
      setTimeout(() => snapshotWindowState('screenshot restore +200ms'), 200)
    }
  }
})

let pasteCounter = 0
ipcMain.handle(IPC.PASTE_IMAGE, async (_event, dataUrl: string) => {
  try {
    const { writeFileSync } = require('fs')
    const { join } = require('path')
    const { tmpdir } = require('os')

    // Parse data URL: "data:image/png;base64,..."
    const match = dataUrl.match(/^data:(image\/(\w+));base64,(.+)$/)
    if (!match) return null

    const [, mimeType, ext, base64Data] = match
    const buf = Buffer.from(base64Data, 'base64')
    const timestamp = Date.now()
    const filePath = join(tmpdir(), `clui-paste-${timestamp}.${ext}`)
    writeFileSync(filePath, buf)

    return {
      id: crypto.randomUUID(),
      type: 'image',
      name: `pasted image ${++pasteCounter}.${ext}`,
      path: filePath,
      mimeType,
      dataUrl,
      size: buf.length,
    }
  } catch {
    return null
  }
})

ipcMain.handle(IPC.TRANSCRIBE_AUDIO, async (_event, audioBase64: string) => {
  const { writeFileSync, existsSync, unlinkSync, readFileSync } = require('fs')
  const { execSync } = require('child_process')
  const { join } = require('path')
  const { tmpdir } = require('os')

  const tmpWav = join(tmpdir(), `clui-voice-${Date.now()}.wav`)
  try {
    const buf = Buffer.from(audioBase64, 'base64')
    writeFileSync(tmpWav, buf)

    // Find whisper-cli (whisper-cpp homebrew) or whisper (python)
    const candidates = [
      '/opt/homebrew/bin/whisper-cli',
      '/usr/local/bin/whisper-cli',
      '/opt/homebrew/bin/whisper',
      '/usr/local/bin/whisper',
      join(homedir(), '.local/bin/whisper'),
    ]

    let whisperBin = ''
    for (const c of candidates) {
      if (existsSync(c)) { whisperBin = c; break }
    }

    if (!whisperBin) {
      try {
        whisperBin = execSync('/bin/zsh -lc "whence -p whisper-cli"', { encoding: 'utf-8' }).trim()
      } catch {}
    }
    if (!whisperBin) {
      try {
        whisperBin = execSync('/bin/zsh -lc "whence -p whisper"', { encoding: 'utf-8' }).trim()
      } catch {}
    }

    if (!whisperBin) {
      return {
        error: 'Whisper not found. Install with: brew install whisper-cpp',
        transcript: null,
      }
    }

    const isWhisperCpp = whisperBin.includes('whisper-cli')

    // Find model file — prefer multilingual (auto-detect language) over .en (English-only)
    const modelCandidates = [
      join(homedir(), '.local/share/whisper/ggml-tiny.bin'),
      join(homedir(), '.local/share/whisper/ggml-base.bin'),
      '/opt/homebrew/share/whisper-cpp/models/ggml-tiny.bin',
      '/opt/homebrew/share/whisper-cpp/models/ggml-base.bin',
      // Fall back to English-only models if multilingual not available
      join(homedir(), '.local/share/whisper/ggml-tiny.en.bin'),
      join(homedir(), '.local/share/whisper/ggml-base.en.bin'),
      '/opt/homebrew/share/whisper-cpp/models/ggml-tiny.en.bin',
      '/opt/homebrew/share/whisper-cpp/models/ggml-base.en.bin',
    ]

    let modelPath = ''
    for (const m of modelCandidates) {
      if (existsSync(m)) { modelPath = m; break }
    }

    // Detect if using an English-only model (.en suffix) — force English if so
    const isEnglishOnly = modelPath.includes('.en.')
    log(`Transcribing with: ${whisperBin} (model: ${modelPath || 'default'}, lang: ${isEnglishOnly ? 'en' : 'auto'})`)

    let output: string
    if (isWhisperCpp) {
      // whisper-cpp: whisper-cli -m model -f file --no-timestamps
      if (!modelPath) {
        return {
          error: 'Whisper model not found. Download with:\nmkdir -p ~/.local/share/whisper && curl -L -o ~/.local/share/whisper/ggml-tiny.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin',
          transcript: null,
        }
      }
      const langFlag = isEnglishOnly ? '-l en' : '-l auto'
      output = execSync(
        `"${whisperBin}" -m "${modelPath}" -f "${tmpWav}" --no-timestamps ${langFlag}`,
        { encoding: 'utf-8', timeout: 30000, env: getShellEnv() }
      )
    } else {
      // Python whisper: auto-detect language unless English-only model
      const langFlag = isEnglishOnly ? '--language en' : ''
      output = execSync(
        `"${whisperBin}" "${tmpWav}" --model tiny ${langFlag} --output_format txt --output_dir "${tmpdir()}"`,
        { encoding: 'utf-8', timeout: 30000, env: getShellEnv() }
      )
      // Python whisper writes .txt file
      const txtPath = tmpWav.replace('.wav', '.txt')
      if (existsSync(txtPath)) {
        const transcript = readFileSync(txtPath, 'utf-8').trim()
        try { unlinkSync(txtPath) } catch {}
        return { error: null, transcript }
      }
    }

    // whisper-cpp prints to stdout directly
    // Strip any leading [timestamp] patterns and whitespace
    const transcript = output
      .replace(/\[[\d:.]+\s*-->\s*[\d:.]+\]\s*/g, '')
      .trim()

    return { error: null, transcript: transcript || '' }
  } catch (err: any) {
    log(`Transcription error: ${err.message}`)
    return {
      error: `Transcription failed: ${err.message}`,
      transcript: null,
    }
  } finally {
    try { unlinkSync(tmpWav) } catch {}
  }
})

ipcMain.handle(IPC.GET_DIAGNOSTICS, () => {
  const { readFileSync, existsSync } = require('fs')
  const health = controlPlane.getHealth()

  let recentLogs = ''
  if (existsSync(LOG_FILE)) {
    try {
      const content = readFileSync(LOG_FILE, 'utf-8')
      const lines = content.split('\n')
      recentLogs = lines.slice(-100).join('\n')
    } catch {}
  }

  return {
    health,
    logPath: LOG_FILE,
    recentLogs,
    platform: process.platform,
    arch: process.arch,
    electronVersion: process.versions.electron,
    nodeVersion: process.versions.node,
    appVersion: app.getVersion(),
    transport: health.backendMode || 'gateway',
  }
})

ipcMain.handle(IPC.OPEN_IN_TERMINAL, (_event, arg: string | null | { sessionId?: string | null; projectPath?: string }) => {
  const { execFile } = require('child_process')
  const settings = getConnectionSettingsWithSecrets()
  const openclawBin = 'openclaw'

  let sessionId: string | null = null
  let projectPath: string = process.cwd()
  if (typeof arg === 'string') {
    sessionId = arg
  } else if (arg && typeof arg === 'object') {
    sessionId = arg.sessionId ?? null
    projectPath = arg.projectPath && arg.projectPath !== '~' ? arg.projectPath : process.cwd()
  }

  const projectDir = projectPath.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  const commandParts = [`${openclawBin} tui`]
  if (sessionId) commandParts.push(`--session ${sessionId}`)
  if (settings.gatewayUrl && settings.gatewayUrl !== 'ws://127.0.0.1:18789') {
    commandParts.push(`--url ${settings.gatewayUrl}`)
  }
  if (settings.token) {
    commandParts.push(`--token ${settings.token.replace(/"/g, '\\"')}`)
  }
  const cmd = `cd \\"${projectDir}\\" && ${commandParts.join(' ')}`

  const script = `tell application "Terminal"
  activate
  do script "${cmd}"
end tell`

  try {
    execFile('/usr/bin/osascript', ['-e', script], (err: Error | null) => {
      if (err) log(`Failed to open terminal: ${err.message}`)
      else log(`Opened terminal with: ${cmd}`)
    })
    return true
  } catch (err: unknown) {
    log(`Failed to open terminal: ${err}`)
    return false
  }
})

// ─── Skills IPC ───
// Dual-source: try gateway first, fall back to CLI catalog.

ipcMain.handle(IPC.MARKETPLACE_FETCH, async () => {
  log('IPC MARKETPLACE_FETCH')
  try {
    // Try gateway first (has live eligibility data)
    const gatewaySkills = await controlPlane.listSkills().catch(() => [])
    if (gatewaySkills.length > 0) {
      return { plugins: gatewaySkills, error: null }
    }
    // Fall back to CLI catalog
    const { fetchCatalog } = await import('./marketplace/catalog')
    return await fetchCatalog(true)
  } catch (error) {
    return { plugins: [], error: error instanceof Error ? error.message : String(error) }
  }
})

ipcMain.handle(IPC.MARKETPLACE_INSTALLED, async () => {
  log('IPC MARKETPLACE_INSTALLED')
  try {
    const skills = await controlPlane.listSkills().catch(() => [])
    if (skills.length > 0) {
      return skills.filter((skill) => skill.installed).map((skill) => skill.skillKey)
    }
    const { listInstalled } = await import('./marketplace/catalog')
    return await listInstalled()
  } catch {
    return []
  }
})

ipcMain.handle(IPC.MARKETPLACE_INSTALL, async (_event, { name, pluginName, installId, bins }: { name?: string; pluginName?: string; installId?: string; bins?: string[] }) => {
  const skillName = name || pluginName || ''
  log(`IPC MARKETPLACE_INSTALL: ${skillName}`)

  // If this is a dependency install (has missing bins), install them first
  if (bins && bins.length > 0) {
    const { installDependency } = await import('./marketplace/catalog')
    const depResult = await installDependency(skillName, bins)
    if (!depResult.ok) return depResult
    return { ok: true }
  }

  // If it's a plugin enable/install request
  if (skillName.startsWith('openclaw-plugin:')) {
    const pluginId = skillName.replace('openclaw-plugin:', '')
    const { installPluginViaCLI } = await import('./marketplace/catalog')
    return await installPluginViaCLI(pluginId)
  }

  // Try gateway first, fall back to CLI
  try {
    const gatewayResult = await controlPlane.installSkill(skillName, installId || '')
    if (gatewayResult.ok) return gatewayResult
  } catch {
    log(`Gateway install failed for ${skillName}, trying CLI fallback`)
  }

  // CLI fallback for skills
  const { installSkillViaCLI } = await import('./marketplace/catalog')
  return await installSkillViaCLI(skillName)
})

ipcMain.handle(IPC.MARKETPLACE_UNINSTALL, async (_event, { pluginName }: { pluginName: string }) => {
  log(`IPC MARKETPLACE_UNINSTALL: ${pluginName}`)

  // If it's a plugin, disable it via CLI
  if (pluginName.startsWith('openclaw-plugin:') || pluginName.includes('/')) {
    const pluginId = pluginName.replace('openclaw-plugin:', '')
    const { enablePlugin } = await import('./marketplace/catalog')
    return await enablePlugin(pluginId, false)
  }

  // Try gateway, fall back to CLI disable
  try {
    return await controlPlane.updateSkill(pluginName, { enabled: false })
  } catch {
    const { enablePlugin } = await import('./marketplace/catalog')
    return await enablePlugin(pluginName, false)
  }
})

ipcMain.handle(IPC.LIST_SKILLS, async (_event, agentId?: string) => {
  // Try gateway first, fall back to CLI
  const gatewaySkills = await controlPlane.listSkills(agentId).catch(() => [])
  if (gatewaySkills.length > 0) return gatewaySkills
  const { fetchCatalog } = await import('./marketplace/catalog')
  const result = await fetchCatalog()
  return result.plugins
})

ipcMain.handle(IPC.INSTALL_SKILL, async (_event, { name, installId, bins }: { name: string; installId: string; bins?: string[] }) => {
  // Handle dependency installation
  if (bins && bins.length > 0) {
    const { installDependency } = await import('./marketplace/catalog')
    return await installDependency(name, bins)
  }

  // Try gateway first, fall back to CLI
  try {
    const result = await controlPlane.installSkill(name, installId)
    if (result.ok) return result
  } catch {
    log(`Gateway installSkill failed for ${name}, using CLI fallback`)
  }

  const { installSkillViaCLI } = await import('./marketplace/catalog')
  return await installSkillViaCLI(name)
})

ipcMain.handle(IPC.UPDATE_SKILL, async (_event, { skillKey, update }: { skillKey: string; update: { enabled?: boolean; apiKey?: string; env?: Record<string, string> } }) => {
  return await controlPlane.updateSkill(skillKey, update)
})

ipcMain.handle(IPC.RUN_ONBOARDING_ACTION, async (_event, { action }: { action: OnboardingActionId }): Promise<OnboardingActionResult> => {
  const environment = getOpenClawEnvironmentSnapshot(getConnectionSettings().gatewayUrl)
  const cliCommand = quoteShellPath(environment.cliPath || 'openclaw')

  switch (action) {
    case 'install_cli':
      if (environment.cliInstalled) {
        return { ok: true, message: 'OpenClaw CLI is already installed.' }
      }
      if (!environment.brewInstalled) {
        return { ok: false, message: 'Homebrew was not detected. Install Homebrew or OpenClaw manually first.' }
      }
      return openCommandInTerminal('brew install openclaw')
        ? { ok: true, message: 'Opened Terminal to install OpenClaw with Homebrew.', launchedTerminal: true }
        : { ok: false, message: 'Failed to open Terminal for the install command.' }

    case 'setup_openclaw':
      if (!environment.cliInstalled) {
        return { ok: false, message: 'Install the OpenClaw CLI first.' }
      }
      return openCommandInTerminal(`${cliCommand} onboard`)
        ? { ok: true, message: 'Opened Terminal for the official OpenClaw onboarding flow.', launchedTerminal: true }
        : { ok: false, message: 'Failed to open Terminal for onboarding.' }

    case 'run_onboard':
      if (!environment.cliInstalled) {
        return { ok: false, message: 'Install the OpenClaw CLI first.' }
      }
      return openCommandInTerminal(`${cliCommand} onboard`)
        ? { ok: true, message: 'Opened Terminal for the official OpenClaw onboarding wizard.', launchedTerminal: true }
        : { ok: false, message: 'Failed to open Terminal for onboarding.' }

    case 'configure_models_skills':
      if (!environment.cliInstalled) {
        return { ok: false, message: 'Install the OpenClaw CLI first.' }
      }
      return openCommandInTerminal(`${cliCommand} configure --section workspace --section model --section gateway --section skills`)
        ? { ok: true, message: 'Opened Terminal to configure workspace, gateway, models, and skills.', launchedTerminal: true }
        : { ok: false, message: 'Failed to open Terminal for model and skill configuration.' }

    case 'fix_gateway': {
      if (!environment.cliInstalled) {
        return { ok: false, message: 'Install the OpenClaw CLI first.' }
      }
      if (environment.gatewayReachable) {
        return { ok: true, message: 'The OpenClaw gateway is already reachable.' }
      }
      const steps: string[] = []
      if (environment.needsOnboarding) {
        return openCommandInTerminal(`${cliCommand} onboard`)
          ? {
              ok: true,
              message: 'OpenClaw still needs onboarding before the gateway can start, so Orbit opened the official onboarding wizard in Terminal.',
              launchedTerminal: true,
            }
          : { ok: false, message: 'OpenClaw still needs onboarding before the gateway can start, and Orbit could not open Terminal.' }
      }
      if (!environment.gatewayServiceInstalled) {
        const installResult = await runOpenClawCommand(['gateway', 'install', '--force'])
        if (!installResult.ok) return installResult
        steps.push('Installed the OpenClaw gateway service.')
      }
      const startResult = await runOpenClawCommand(['gateway', 'start'])
      if (startResult.ok) {
        steps.push('Started the OpenClaw gateway service.')
        return { ok: true, message: steps.join('\n') }
      }

      const repairResult = await runOpenClawCommand(['doctor', '--repair', '--yes'])
      if (!repairResult.ok) {
        return {
          ok: false,
          message: `${steps.join('\n')}${steps.length > 0 ? '\n\n' : ''}${startResult.message}`,
        }
      }

      const retryStartResult = await runOpenClawCommand(['gateway', 'start'])
      if (!retryStartResult.ok) {
        return {
          ok: false,
          message: `${steps.join('\n')}${steps.length > 0 ? '\n\n' : ''}${retryStartResult.message}`,
        }
      }

      steps.push('Repaired OpenClaw health checks and started the gateway service.')
      return { ok: true, message: steps.join('\n') }
    }
  }
})

ipcMain.handle(IPC.START_GUIDED_SETUP, async (_event, { input }: { input: GuidedSetupInput }): Promise<GuidedSetupResult> => {
  if (guidedSetupBusy) {
    return {
      ok: false,
      runId: '',
      message: 'A guided setup run is already in progress.',
      logs: [],
      summary: [],
      environment: getOpenClawEnvironmentSnapshot(getConnectionSettings().gatewayUrl),
      connectionSettings: getConnectionSettings(),
    }
  }

  guidedSetupBusy = true
  try {
    return await runGuidedSetup({
      input,
      controlPlane,
      emitProgress: (event: GuidedSetupEvent) => broadcast(IPC.GUIDED_SETUP_EVENT, event),
    })
  } finally {
    guidedSetupBusy = false
  }
})

// ─── Theme Detection ───

ipcMain.handle(IPC.GET_THEME, () => {
  return { isDark: nativeTheme.shouldUseDarkColors }
})

nativeTheme.on('updated', () => {
  broadcast(IPC.THEME_CHANGED, nativeTheme.shouldUseDarkColors)
})

// ─── App Lifecycle ───

function toggleMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }
  const toggleId = ++toggleSequence
  if (SPACES_DEBUG) {
    log(`[spaces] toggle#${toggleId} start`)
    snapshotWindowState(`toggle#${toggleId} pre`)
  }

  // Pure toggle: visible → hide, not visible → show
  if (mainWindow.isVisible()) {
    mainWindow.hide()
    if (SPACES_DEBUG) scheduleToggleSnapshots(toggleId, 'hide')
  } else {
    showMainWindow('toggle')
    if (SPACES_DEBUG) scheduleToggleSnapshots(toggleId, 'show')
  }
}

function createTray(): void {
  if (tray) return
  const trayIconPath = resolveResourcePath('trayTemplate.png')
  log(`Creating tray with icon: ${trayIconPath}`)

  try {
    tray = new Tray(trayIconPath)
    tray.setToolTip(BRANDING.productName)
    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Show / Hide Orbit',
        click: () => toggleMainWindow(),
      },
      { type: 'separator' },
      {
        label: 'About OpenClaw Orbit',
        click: () => {
          dialog.showMessageBox({
            type: 'info',
            title: BRANDING.productName,
            message: `${BRANDING.productName}\nv${app.getVersion()}\n\nBy ${BRANDING.authorName}\n${BRANDING.companyName}\n\nOpen Source · MIT License`,
          })
        },
      },
      { type: 'separator' },
      {
        label: 'Quit Orbit',
        click: () => app.quit(),
      },
    ])
    tray.setContextMenu(contextMenu)
    tray.on('click', () => toggleMainWindow())
  } catch (err) {
    log(`Failed to create tray: ${err}`)
  }
}

app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) {
    app.dock.show()

    // Set dock icon explicitly
    try {
      const dockIconPath = resolveResourcePath('icon.png')
      const { nativeImage } = require('electron')
      const dockIcon = nativeImage.createFromPath(dockIconPath)
      if (!dockIcon.isEmpty()) {
        app.dock.setIcon(dockIcon)
      }
    } catch (err) {
      log(`Failed to set dock icon: ${err}`)
    }
  }

  createWindow()
  createTray()
  snapshotWindowState('after createWindow')

  // Register global shortcut: Alt+Space to toggle window
  try {
    const registered = globalShortcut.register('Alt+Space', () => {
      log('[shortcut] Alt+Space pressed')
      toggleMainWindow()
    })
    if (registered) {
      log('[shortcut] Alt+Space registered successfully')
    } else {
      log('[shortcut] Alt+Space registration failed — may be claimed by another app')
    }
  } catch (err) {
    log(`[shortcut] Failed to register Alt+Space: ${err}`)
  }

  if (SPACES_DEBUG) {
    mainWindow?.on('show', () => snapshotWindowState('event window show'))
    mainWindow?.on('hide', () => snapshotWindowState('event window hide'))
    mainWindow?.on('focus', () => snapshotWindowState('event window focus'))
    mainWindow?.on('blur', () => snapshotWindowState('event window blur'))
    mainWindow?.webContents.on('focus', () => snapshotWindowState('event webContents focus'))
    mainWindow?.webContents.on('blur', () => snapshotWindowState('event webContents blur'))

    app.on('browser-window-focus', () => snapshotWindowState('event app browser-window-focus'))
    app.on('browser-window-blur', () => snapshotWindowState('event app browser-window-blur'))

    screen.on('display-added', (_e, display) => {
      log(`[spaces] event display-added id=${display.id}`)
      snapshotWindowState('event display-added')
    })
    screen.on('display-removed', (_e, display) => {
      log(`[spaces] event display-removed id=${display.id}`)
      snapshotWindowState('event display-removed')
    })
    screen.on('display-metrics-changed', (_e, display, changedMetrics) => {
      log(`[spaces] event display-metrics-changed id=${display.id} changed=${changedMetrics.join(',')}`)
      snapshotWindowState('event display-metrics-changed')
    })
  }

  app.on('activate', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createWindow()
      return
    }
    if (!mainWindow.isVisible() || mainWindow.isMinimized()) {
      showMainWindow('app activate')
      return
    }
    mainWindow.focus()
  })
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
  controlPlane.shutdown()
  flushLogs()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
