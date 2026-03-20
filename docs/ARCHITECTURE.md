# OpenClaw Orbit Architecture

## Overview

OpenClaw Orbit is an Electron desktop application that provides a graphical interface for the OpenClaw Gateway and CLI. It connects via WebSocket to the OpenClaw Gateway, with a CLI fallback for offline use. It presents conversations in a floating overlay window.

```
┌──────────────────────────────────────────────────────────────┐
│                     Renderer Process                         │
│  React 19 + Zustand 5 + Tailwind CSS 4 + Framer Motion      │
│                                                              │
│  ┌──────────┐ ┌──────────────┐ ┌──────────┐ ┌────────────┐  │
│  │ TabStrip  │ │Conversation  │ │ InputBar │ │ Marketplace│  │
│  │          │ │   View       │ │          │ │   Panel    │  │
│  └──────────┘ └──────────────┘ └──────────┘ └────────────┘  │
│                         │                                    │
│                    sessionStore (Zustand)                     │
│                         │                                    │
│              window.openclawUI (preload bridge)              │
├──────────────────────────────────────────────────────────────┤
│                     Preload Script                            │
│  Typed IPC bridge — contextBridge.exposeInMainWorld          │
├──────────────────────────────────────────────────────────────┤
│                     Main Process                             │
│                                                              │
│  ┌──────────────────────────────────────────────────────┐    │
│  │                   ControlPlane                        │    │
│  │  Tab registry, session lifecycle, queue management    │    │
│  │                                                       │    │
│  │  ┌─────────────┐  ┌──────────────────┐               │    │
│  │  │ Gateway      │  │ CLI Adapter      │               │    │
│  │  │ Adapter      │  │ (fallback when   │               │    │
│  │  │ (WebSocket)  │──│  gateway offline)│               │    │
│  │  └─────────────┘  └──────────────────┘               │    │
│  └──────────────────────────────────────────────────────┘    │
│                                                              │
│  ┌────────────────────┐  ┌────────────────────────────┐      │
│  │ Device Identity    │  │ Marketplace Catalog        │      │
│  │ ed25519 auth       │  │ Gateway + CLI dual-source  │      │
│  └────────────────────┘  └────────────────────────────┘      │
└──────────────────────────────────────────────────────────────┘
         │                              │
    WebSocket (ws://127.0.0.1:18789)    OpenClaw CLI
    (OpenClaw Gateway)                  (fallback)
```

## Main Process (`src/main/`)

### ControlPlane (`openclaw/control-plane.ts`)

Single authority for all tab and session lifecycle. Manages:

- **Tab registry** — maps tabId → session metadata, status, process PID.
- **State machine** — each tab transitions through: `connecting → idle → running → completed → failed → dead`.
- **Request routing** — maps requestIds to active chat sessions.
- **Queue + backpressure** — max 32 pending requests, prompts queue behind running tasks.
- **Health reconciliation** — responds to renderer polls with tab status + connection liveness.
- **Session ID tracking** — maps OpenClaw session IDs to tabs for event routing.

### GatewayAdapter (`openclaw/gateway-adapter.ts`)

Manages WebSocket connection to the OpenClaw Gateway (`ws://127.0.0.1:18789`):

- Authenticates using ed25519 device signatures via `DeviceIdentity`.
- Sends chat prompts via `chat.send` RPC.
- Receives streaming chat events and normalizes them into `NormalizedEvent` types.
- Handles reconnection with exponential backoff.
- Supports skill/plugin management RPCs (`skills.status`, `skills.install`, etc.).

### CLI Adapter (`openclaw/cli-adapter.ts`)

Fallback when Gateway is offline. Spawns `openclaw` CLI processes for prompt execution. Parses NDJSON output from CLI into the same `NormalizedEvent` types.

### Device Identity (`openclaw/device-identity.ts`)

Manages ed25519 keypair for Gateway authentication:
- Generates and persists device keypair to `~/Library/Application Support/openclaw-orbit/openclaw-device-identity.json`.
- Signs authentication challenges for WebSocket handshake.

### Marketplace Catalog (`marketplace/catalog.ts`)

Fetches skill and plugin metadata from dual sources:
- **Gateway RPC** `skills.status` (primary, when connected).
- **OpenClaw CLI** `openclaw skills list --json` + `openclaw plugins list --json` (fallback).

Supports dependency installation (`brew install` / `npm install -g`), plugin enable/disable via CLI, and semantic tag categorization.

### Guided Setup (`openclaw/guided-setup.ts`)

Wizard flow for first-time users:
- Persona selection (coder, student, researcher, operator, founder).
- AI provider connection (API key configuration).
- OpenClaw CLI installation if missing.

## Preload (`src/preload/`)

The preload script uses `contextBridge.exposeInMainWorld` to expose a typed `window.openclawUI` API. This is the only communication surface between renderer and main process.

All methods map to `ipcRenderer.invoke()` (request-response) or `ipcRenderer.send()` (fire-and-forget). The full API surface is defined in the `OpenClawUIAPI` interface.

## Renderer (`src/renderer/`)

### State Management

Single Zustand store (`stores/sessionStore.ts`) holds all application state:
- Tab list with full `TabState` objects (messages, status, attachments, permissions, etc.)
- Active tab selection
- Marketplace state (catalog, search, filter, install progress)
- UI state (expanded, marketplace open)

### Theme System (`theme.ts`)

Dual color palette (dark + light) defined as JS objects. `useColors()` hook returns the active palette reactively. All tokens are synced to CSS custom properties via `syncTokensToCss()`.

Theme mode state machine: `system | light | dark` with separate `_systemIsDark` tracking for OS value.

### Key Components

- **TabStrip** — tab bar with new tab, history picker, settings popover.
- **ConversationView** — scrollable message timeline with markdown rendering (react-markdown + remark-gfm), tool call cards, permission cards.
- **InputBar** — prompt input with attachment chips, voice recording, slash command menu, model picker.
- **MarketplacePanel** — skills & plugins browser with search, semantic tag filters, dependency installation, plugin enable/disable.

### Performance Patterns

- Narrow Zustand selectors with custom equality functions (field-level comparison) to prevent re-renders during streaming.
- RAF-throttled mousemove handler for click-through detection.
- Debounced marketplace search (200ms).
- Health reconciliation skips setState when no tabs changed.

## IPC Channel Map

All channels are defined in `src/shared/types.ts` under the `IPC` const. Events flow through a single `openclaw-ui:normalized-event` channel for all chat stream events, with separate channels for tab status changes and enriched errors.

## Data Flow: Prompt → Response

```
User types prompt
    → InputBar calls window.openclawUI.prompt(tabId, requestId, options)
    → ipcRenderer.invoke('openclaw-ui:prompt', ...)
    → Main: ControlPlane.submitPrompt()
    → GatewayAdapter.sendChat() [WebSocket RPC: chat.send]
    → Gateway broadcasts chat events
    → ControlPlane.handleChatEvent() → NormalizedEvent
    → IPC broadcast to renderer
    → Renderer: useOpenClawEvents hook receives events
    → sessionStore.handleNormalizedEvent() updates messages
    → React re-renders ConversationView
```
