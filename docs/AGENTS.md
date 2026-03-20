# Agent Guide — OpenClaw Orbit

> This file is optimized for AI coding agents (Claude Code, Cursor, Copilot, etc.).
> For human-readable docs see [ARCHITECTURE.md](ARCHITECTURE.md) and [CONTRIBUTING.md](../CONTRIBUTING.md).

## What This Project Is

OpenClaw Orbit is a **macOS-only Electron overlay** that connects to the OpenClaw Gateway (WebSocket) to provide a floating pill UI for AI chat, skill management, and tool approval. It is NOT a web app, NOT a VS Code extension — it's a native desktop overlay.

## Quick Reference

| Action | Command |
|--------|---------|
| Install deps | `npm install` |
| Dev mode (hot-reload) | `npm run dev` |
| Type-check / build | `npm run build` |
| Toggle overlay | `Alt+Space` |
| Debug logging | writes to `~/.clui-debug.log` |

**Main process changes require full restart.** Renderer changes hot-reload.

## Architecture (3-Layer)

```
Renderer (React 19 + Zustand 5 + Tailwind CSS 4)
    ↕  contextBridge IPC (src/preload/index.ts)
Main Process (Node.js / Electron 41)
    ↕  WebSocket
OpenClaw Gateway (ws://127.0.0.1:18789)
```

### Layer Responsibilities

| Layer | Directory | Manages |
|-------|-----------|---------|
| **Renderer** | `src/renderer/` | UI state, theming, user input, message display |
| **Preload** | `src/preload/` | Typed IPC bridge (`window.openclawUI` API). Security boundary. |
| **Main** | `src/main/` | Gateway connection, tab lifecycle, marketplace, guided setup |

### Key Files by Concern

| Concern | File(s) |
|---------|---------|
| Gateway WebSocket adapter | `src/main/openclaw/gateway-adapter.ts` |
| Tab lifecycle & orchestration | `src/main/openclaw/control-plane.ts` |
| CLI fallback adapter | `src/main/openclaw/cli-adapter.ts` |
| Guided setup wizard | `src/main/openclaw/guided-setup.ts` |
| Device auth (ed25519) | `src/main/openclaw/device-identity.ts` |
| All TypeScript types & IPC channels | `src/shared/types.ts` |
| Zustand state store | `src/renderer/stores/sessionStore.ts` |
| Theme / color system | `src/renderer/theme.ts` |
| Main window & IPC handler setup | `src/main/index.ts` |
| Marketplace catalog (CLI + gateway) | `src/main/marketplace/catalog.ts` |

## Data Flow: Prompt → Response

```
InputBar.tsx → window.openclawUI.prompt(tabId, requestId, opts)
  → ipcRenderer.invoke('openclaw-ui:prompt')
  → ControlPlane.submitPrompt()
  → GatewayAdapter.sendChat() [WebSocket RPC: chat.send]
  → Gateway broadcasts chat events
  → ControlPlane.handleChatEvent() → NormalizedEvent
  → IPC broadcast to renderer
  → useOpenClawEvents hook → sessionStore.handleNormalizedEvent()
  → React re-renders
```

## Canonical Types

All IPC and event types live in `src/shared/types.ts`. Key types:

- **`NormalizedEvent`** — union of all events the main process emits to the renderer
- **`TabState`** — full state of a single tab (status, messages, permissions, session metadata)
- **`TabStatus`** — state machine: `connecting → idle → running → completed/failed/dead`
- **`IPC`** — const object with all IPC channel names (use these, never raw strings)
- **`RunOptions`** — options passed when sending a prompt
- **`CatalogPlugin` / `SkillStatusEntry`** — marketplace skill/plugin metadata

## Conventions & Rules

### Must Follow

1. **TypeScript strict mode** — zero errors required (`npm run build` must pass)
2. **Use `IPC.*` constants** for all IPC channel names — never hardcode strings
3. **Use `useColors()` hook** for all color references in renderer — never hardcode colors
4. **Narrow Zustand selectors** with custom equality functions for performance
5. **All new IPC channels** must be added to `src/shared/types.ts` AND wired in both `src/preload/index.ts` and `src/main/index.ts`
6. **Tab state transitions** go through `ControlPlane` only — never mutate tab state directly

### Security — Do Not Break

- **Gateway auth** uses ed25519 device signatures — do not weaken
- **Preload isolation** — `contextIsolation: true`, `nodeIntegration: false`
- **Sensitive fields** (tokens, passwords, secrets, keys) are masked before display

### Don't

- Don't import main-process modules from renderer (or vice versa) — the preload bridge is the only crossing point
- Don't add Electron `remote` module usage — it's disabled for security
- Don't use `node-pty` for new features — it's legacy

## Adding a New Feature — Checklist

### New IPC channel
1. Add channel name to `IPC` const in `src/shared/types.ts`
2. Add handler in `src/main/index.ts` (`ipcMain.handle` or `ipcMain.on`)
3. Expose via `contextBridge` in `src/preload/index.ts`
4. Call from renderer via `window.openclawUI.*`

### New UI component
1. Create in `src/renderer/components/`
2. Use `useColors()` for all colors
3. Use Phosphor icons (`@phosphor-icons/react`) — not other icon libraries
4. Animations via Framer Motion

## Stack

| Layer | Tech | Version |
|-------|------|---------|
| Desktop | Electron | 41 |
| Build | electron-vite | 3 |
| UI | React | 19 |
| State | Zustand | 5 |
| Styling | Tailwind CSS | 4 |
| Animation | Framer Motion | 12 |
| Icons | Phosphor Icons | 2 |
| Markdown | react-markdown + remark-gfm | 9 / 4 |

## Network Surface

| Endpoint | Purpose | Required |
|----------|---------|----------|
| `ws://127.0.0.1:18789` | OpenClaw Gateway | Yes |
| OpenClaw CLI | Skill/plugin management, fallback | No |

No telemetry. No analytics. No auto-update.
