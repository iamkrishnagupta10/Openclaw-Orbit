# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in OpenClaw Orbit, please report it responsibly:

1. **Do not** open a public GitHub issue.
2. Email [krishna@themisty.com](mailto:krishna@themisty.com) directly or use GitHub's private vulnerability reporting feature.
3. Include a description of the vulnerability, steps to reproduce, and potential impact.

We will acknowledge receipt within 48 hours and aim to provide a fix or mitigation within 7 days for critical issues.

## Security Architecture

Orbit runs entirely on your local machine. Key security properties:

- **No cloud backend** — all AI interaction goes through the local OpenClaw CLI and gateway.
- **No telemetry or analytics** — zero outbound data collection.
- **Gateway communication** — WebSocket to `127.0.0.1:18789` (loopback only by default).
- **Device authentication** — ed25519 keypair with signed device payloads for gateway auth.
- **Preload isolation** — the renderer has no direct access to Node.js APIs; all IPC goes through a typed `window.openclawUI` bridge.
- **Context isolation** — `contextIsolation: true`, `nodeIntegration: false`.

## Network Surface

| Endpoint | Direction | Purpose |
|----------|-----------|---------|
| `127.0.0.1:18789` | Local only | OpenClaw Gateway WebSocket |
| OpenClaw CLI | Local | Skill/plugin management, fallback |

No other network connections are made by Orbit itself. The OpenClaw gateway may make its own connections as part of normal AI provider operation.

## Supported Versions

| Version | Supported |
|---------|-----------|
| 1.0.x   | Yes       |
