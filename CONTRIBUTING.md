# Contributing to OpenClaw Orbit

Thanks for your interest in contributing! OpenClaw Orbit is a floating desktop command deck for OpenClaw, and we welcome bug reports, feature ideas, and pull requests.

## Getting Started

1. Make sure you have the prerequisites:
   - macOS 13+ (Ventura or later)
   - Node.js 18+ (`node --version`)
   - Xcode Command Line Tools (`xcode-select --install`)
   - OpenClaw CLI (`openclaw --version`)

2. Fork and clone the repo:
   ```bash
   git clone https://github.com/<your-username>/Openclaw-Orbit.git
   cd Openclaw-Orbit
   ```

3. Install dependencies:
   ```bash
   npm install
   ```

4. Start the dev server:
   ```bash
   npm run dev
   ```

5. Make your changes in `src/`

6. Verify your changes build cleanly:
   ```bash
   npm run build
   ```

## Development Tips

- **Main process** changes (`src/main/`) require a full restart (`Ctrl+C` then `npm run dev`).
- **Renderer** changes (`src/renderer/`) hot-reload automatically.
- Debug logs are written to `~/.clui-debug.log`.
- The app creates a transparent, click-through window. Use `Alt+Space` to toggle visibility.

## Project Structure

```
src/
├── main/                   # Electron main process
│   ├── openclaw/           # ControlPlane, GatewayAdapter, guided-setup
│   ├── marketplace/        # Skill/plugin catalog
│   ├── skills/             # Skill manifest & installer
│   └── index.ts            # Window, IPC handlers, tray
├── renderer/               # React frontend
│   ├── components/         # UI components
│   ├── stores/             # Zustand state management
│   ├── hooks/              # React hooks
│   └── theme.ts            # Dark/light theme system
├── preload/                # IPC bridge (window.openclawUI)
└── shared/                 # Types and IPC definitions
```

## Code Style

- TypeScript strict mode.
- Use `useColors()` for all colors — no hardcoded values.
- Zustand selectors should be narrow.
- Prefer editing existing files over creating new ones.

## Pull Requests

1. Create a feature branch from `main`.
2. Keep PRs focused — one concern per PR.
3. Include a brief description of what changed and why.
4. Ensure `npm run build` passes with zero errors.

## Reporting Bugs

Open an issue with:
- macOS version
- Node.js version (`node --version`)
- OpenClaw CLI version (`openclaw --version`)
- Steps to reproduce
- Expected vs. actual behavior

## Security

If you discover a security vulnerability, please report it privately to [krishna@themisty.com](mailto:krishna@themisty.com).

## Contact

- **Krishna Gupta** — [krishna@themisty.com](mailto:krishna@themisty.com)
- **Misty Interactive Studios Inc** — [themisty.com](https://themisty.com)
