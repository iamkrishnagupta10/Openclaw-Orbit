# OpenClaw Orbit Open-Source Readiness Report

**Date:** 2026-03-20
**Assessor:** Automated scan + manual review

---

## 1. Security

### Secrets & Credentials
| Check | Result | Severity |
|-------|--------|----------|
| Hardcoded API keys/tokens | None found | Safe |
| .env files | None exist (not needed — app uses Gateway + CLI) | Safe |
| Private key / cert files | None found | Safe |
| Database connection strings | None (no DB) | Safe |

### Permission System
- Gateway auth uses ed25519 device signatures
- Sensitive fields masked before sending to renderer (`/token|password|secret|key|auth|credential|api.?key/i`)
- Preload isolation: `contextIsolation: true`, `nodeIntegration: false`

**Verdict:** No security blockers.

---

## 2. Privacy

### Hardcoded Paths
| Location | Contains User Paths | Action |
|----------|-------------------|--------|
| `src/**` | No | Safe |
| `scripts/**` | No (uses `$(dirname "$0")`) | Safe |
| `.claude/settings.local.json` | Yes — already gitignored | Safe |

### Personal Information
| Check | Result |
|-------|--------|
| Email addresses in source | None in runtime code |
| package.json author field | Set to project author | Safe |

**Verdict:** No privacy blockers.

---

## 3. Licensing

### Project License
- **Current state:** MIT License included
- **Author:** Krishna Gupta, Misty Interactive Studios Inc

### Dependencies (all MIT-compatible)
| Package | License | Copyleft Risk |
|---------|---------|---------------|
| electron | MIT | None |
| react / react-dom | MIT | None |
| zustand | MIT | None |
| framer-motion | MIT | None |
| node-pty | MIT | None |
| react-markdown | MIT | None |
| remark-gfm | MIT | None |
| @phosphor-icons/react | MIT | None |
| tailwindcss | MIT | None |
| All devDependencies | MIT | None |

**No GPL, AGPL, SSPL, or BUSL dependencies detected.**

### Assets
| Asset | Provenance | Action |
|-------|-----------|--------|
| `resources/icon.*` | Original (created for project) | Documented |
| `resources/notification.mp3` | CC0 generated chime | Resolved |
| `resources/trayTemplate*.png` | Original | Documented |

**Verdict:** All clear.

---

## 4. Developer UX

### Prerequisites for Contributors
- Node.js 18+ (for Electron 41)
- macOS 13+ (primary platform — Electron transparent window, tray)
- OpenClaw CLI installed (core dependency)
- Optional: `whisper-cli` for voice transcription

### Build System
- `npm install` → `npm run dev` (hot-reload) or `npm run build` (production)
- electron-vite handles main/preload/renderer bundling
- `npm run doctor` checks environment

---

## 5. Repository Hygiene

### .gitignore Coverage
- `node_modules/`, `dist/`, `out/`, `build/` — excluded
- `*.log`, `.env*` — excluded
- Editor configs (`.cursor/`, `.vscode/`, `.idea/`) — excluded
- `release/` — excluded
- `.claude/` — excluded

---

## 6. Network Dependencies

| Endpoint | Purpose | Required | Graceful Offline |
|----------|---------|----------|-----------------|
| `ws://127.0.0.1:18789` | OpenClaw Gateway | Yes (primary) | Yes — falls back to CLI |
| OpenClaw CLI | Skill/plugin management, fallback | No (installed locally) | N/A |

No telemetry, analytics, auto-updater, or CDN dependencies.

---

## 7. Release Risk Summary

| Risk | Severity | Status |
|------|----------|--------|
| LICENSE file | ✅ | Present (MIT) |
| README | ✅ | Present |
| CONTRIBUTING/SECURITY docs | ✅ | Present |
| macOS-only (no Windows/Linux) | **Low** | Documented as known limitation |
