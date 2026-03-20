# OpenClaw Orbit

A beautiful, transparent floating desktop command deck for [OpenClaw](https://openclaw.ai) on macOS. Orbit gives you a visual interface to chat with AI, manage skills & plugins, and control your OpenClaw setup — all from a sleek overlay that stays on top of everything.

> **Created by [Krishna Gupta](mailto:krishna@themisty.com) — [Misty Interactive Studios Inc](https://themisty.com)**

---

## Features

- **Floating transparent overlay** — a frameless, click-through window that hovers above all apps. Toggle with **Alt+Space**.
- **Multi-tab AI sessions** — each tab runs its own independent OpenClaw conversation with full history.
- **Skills & Plugins marketplace** — browse, install, and manage all 49+ OpenClaw skills and 30+ plugins directly from the UI.
- **Guided setup wizard** — beginner-friendly onboarding: choose your persona (coder, student, researcher, operator, founder), connect your AI provider, and get set up in minutes.
- **Permission approval UI** — review and approve/deny tool execution requests in-app.
- **File & screenshot attachments** — attach files or capture screenshots directly into the chat.
- **Conversation history** — browse and resume past sessions.
- **Model selection** — switch between AI providers (Anthropic, OpenAI, Google Gemini, OpenRouter, Moonshot, Vercel AI Gateway).
- **Tray icon** — quick access from the macOS menu bar.
- **Dark/Light theme** — follows system appearance automatically.
- **macOS native** — uses NSPanel for proper overlay behavior, ad-hoc signed `.app` bundle.

## Screenshots

The app is a floating pill that sits on top of all your windows:

```
┌─────────────────────────────────────┐
│  Tab 1 │ Tab 2 │ +                  │
├─────────────────────────────────────┤
│                                     │
│  AI conversation appears here       │
│  with tool calls, markdown, etc.    │
│                                     │
├─────────────────────────────────────┤
│  [Attach] [Screenshot] [Skills]     │
│  ┌─────────────────────────────┐    │
│  │  Type your message...    [→]│    │
│  └─────────────────────────────┘    │
└─────────────────────────────────────┘
```

## Quick Start

### Option 1: Download the pre-built app

1. Download `OpenClaw Orbit-1.0.0-arm64.zip` from [Releases](https://github.com/iamkrishnagupta10/Openclaw-Orbit/releases)
2. Unzip and drag **OpenClaw Orbit.app** to your Applications folder
3. Right-click → **Open** (first launch only, to bypass Gatekeeper)
4. Follow the setup wizard to connect your AI provider

### Option 2: Build from source

```bash
# Clone the repo
git clone https://github.com/iamkrishnagupta10/Openclaw-Orbit.git
cd Openclaw-Orbit

# Install dependencies
npm install

# Run in development mode
npm run dev

# Or build a production .app bundle
npm run package:mac
```

### Prerequisites

- **macOS 13+** (Ventura or later)
- **Node.js 18+** ([nodejs.org](https://nodejs.org) or `brew install node`)
- **Xcode Command Line Tools** (`xcode-select --install`)
- **OpenClaw CLI** (installed automatically during setup, or `brew install openclaw`)

## Usage

| Action | How |
|--------|-----|
| Toggle overlay | **Alt+Space** |
| New tab | Click **+** in the tab strip |
| Send message | Type and press **Enter** |
| Attach file | Click the paperclip button |
| Take screenshot | Click the camera button |
| Open Skills panel | Click the brain button |
| Switch model | Click the model name in the status bar |
| Approve/deny tool | Click Allow/Deny in the permission prompt |
| Tray menu | Click the OpenClaw icon in the menu bar |

## Skills & Plugins

Orbit integrates with OpenClaw's entire ecosystem:

### Skills (49+ available)
Skills are tools that OpenClaw can use — Apple Notes, GitHub, Discord, Spotify, 1Password, Notion, Trello, Slack, Weather, and many more. Open the Skills panel to browse, install missing dependencies, and enable/disable them.

### Plugins (30+ available)
Plugins extend OpenClaw's capabilities — channels (iMessage, WhatsApp, Telegram, Discord, Slack), auth providers, and tools. Enable/disable them from the Skills panel.

### ClawHub
Browse the full community catalog at [clawhub.ai](https://clawhub.ai).

## Architecture

```
┌──────────────────────────────────────────────────┐
│  Renderer (React 19 + Zustand + Tailwind CSS 4)  │
│  Components, theme, stores                        │
├──────────────────────────────────────────────────┤
│  Preload (window.openclawUI bridge)               │
│  Secure IPC surface                               │
├──────────────────────────────────────────────────┤
│  Main Process                                     │
│  ControlPlane → Gateway (WebSocket to OpenClaw)   │
│  CLI Adapter (fallback when gateway is offline)   │
│  Marketplace catalog (CLI + Gateway dual-source)  │
│  Guided setup wizard                              │
└──────────────────────────────────────────────────┘
         │
         ▼
┌──────────────────────────────────────────────────┐
│  OpenClaw Gateway (ws://127.0.0.1:18789)         │
│  LaunchAgent background service                   │
│  Skills, Plugins, Agents, Memory, Cron            │
└──────────────────────────────────────────────────┘
```

### Project Structure

```
src/
├── main/                   # Electron main process
│   ├── openclaw/           # ControlPlane, GatewayAdapter, CLI fallback
│   ├── marketplace/        # Skill/plugin catalog (CLI + gateway)
│   ├── skills/             # Skill manifest & auto-installer
│   └── index.ts            # Window, IPC handlers, tray, shortcuts
├── renderer/               # React frontend
│   ├── components/         # TabStrip, ConversationView, InputBar, etc.
│   ├── stores/             # Zustand session store
│   ├── hooks/              # Event listeners, health reconciliation
│   └── theme.ts            # Dark/light palette
├── preload/                # IPC bridge (window.openclawUI)
└── shared/                 # Types, IPC channel definitions
```

### How It Works

1. **Transparent overlay**: Electron `BrowserWindow` with `transparent: true`, `frame: false`, `type: 'panel'` (NSPanel on macOS). Click-through via `setIgnoreMouseEvents` toggled by mousemove handler.
2. **Gateway connection**: WebSocket connection to the OpenClaw gateway with ed25519 device signature authentication.
3. **Dual backend**: Gateway (primary) → CLI fallback (when gateway is offline).
4. **Skills marketplace**: Fetches from gateway `skills.status` RPC; falls back to `openclaw skills list --json` + `openclaw plugins list --json`.
5. **Dependency installation**: Skills with missing binaries get auto-installed via Homebrew or npm.

## Development

```bash
# Hot-reload development
npm run dev

# Production build
npm run build

# Package .app bundle
npm run package:mac

# Environment doctor
npm run doctor
```

- **Main process** changes require restart
- **Renderer** changes hot-reload automatically
- Debug logs: `~/.clui-debug.log`

## Configuration

| File | Purpose |
|------|---------|
| `~/.openclaw/openclaw.json` | OpenClaw configuration |
| `~/.openclaw/.env` | API keys (ANTHROPIC_API_KEY, OPENAI_API_KEY, etc.) |
| `~/Library/Application Support/openclaw-orbit/openclaw-ui-settings.json` | Orbit UI settings |
| `~/Library/Application Support/openclaw-orbit/openclaw-device-identity.json` | Device identity keypair |
| `~/Library/LaunchAgents/ai.openclaw.gateway.plist` | Gateway background service |

## Supported AI Providers

| Provider | Auth Type | Default Model |
|----------|-----------|---------------|
| Anthropic | API Key | claude-opus-4-6 |
| OpenAI | API Key | gpt-5.4 |
| Google Gemini | API Key | gemini-3-pro-preview |
| OpenRouter | API Key | auto |
| Vercel AI Gateway | API Key | anthropic/claude-opus-4.6 |
| Moonshot | API Key | kimi-k2-0905-preview |

## Troubleshooting

**App won't launch?**
```bash
npm run doctor
```

**Can't click the overlay?**
The transparent overlay uses click-through — only UI elements (the pill, buttons, input) are clickable. The rest passes clicks to apps behind it.

**Gateway not connecting?**
```bash
openclaw gateway status
openclaw gateway restart
```

**Skills not loading?**
```bash
openclaw skills list
openclaw skills check
```

**Missing dependencies for a skill?**
Click "Install deps" in the Skills panel, or manually:
```bash
brew install <binary-name>
```

## Tested On

| Component | Version |
|-----------|---------|
| macOS | 15.x (Sequoia) |
| Node.js | 20.x LTS, 22.x |
| Electron | 41.x |
| OpenClaw CLI | 2026.2.1 |

## Known Limitations

- **macOS only** — transparent overlay and NSPanel are macOS-specific
- **Requires OpenClaw CLI** — Orbit is a UI layer, not a standalone AI client
- **Apple Silicon** — pre-built binary is arm64 only (Intel users must build from source)

## Credits

**Created by [Krishna Gupta](mailto:krishna@themisty.com)**
[Misty Interactive Studios Inc](https://themisty.com)

Based on the Clui CC architecture by Lucas Couto.

## License

[MIT](LICENSE)

---

<p align="center">
  <strong>OpenClaw Orbit</strong> — Your AI command deck, floating above everything.<br>
  <a href="https://openclaw.ai">openclaw.ai</a> &middot; <a href="https://clawhub.ai">clawhub.ai</a> &middot; <a href="mailto:krishna@themisty.com">krishna@themisty.com</a>
</p>
