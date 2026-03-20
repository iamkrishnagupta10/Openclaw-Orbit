# Slash Command Capability Matrix

OpenClaw CLI | Date: 2026-03-20

## Command Matrix

| Command | Status | Description |
|---------|--------|-------------|
| `/help` | ✅ | Shows available commands |
| `/model` | ✅ | Switch AI model |
| `/mcp` | ✅ | MCP server management |
| `/status` | ✅ | Show current session status |
| `/clear` | ✅ | Clear conversation history |
| `/doctor` | ✅ | Environment diagnostics |
| `/permissions` | ✅ | Permission management |
| `/cost` | ✅ | Show usage costs |
| `/compact` | ⚠️ | Context compaction (limited support) |

## Verdict Key

- **✅**: Command works and returns structured output
- **⚠️**: Command has limited or partial support
- **❌**: Command not recognized or errors out

## Notes

Slash commands are handled natively by the OpenClaw CLI. Orbit passes them through to the active session. The Gateway handles command routing when connected; the CLI adapter handles them in fallback mode.
