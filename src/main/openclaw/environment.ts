import { execFileSync } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { homedir, hostname } from 'node:os'
import { join } from 'node:path'
import type { OpenClawEnvironmentSnapshot } from '../../shared/types'
import { getShellEnv } from './shell-env'

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null
}

function runCommand(command: string, args: string[]): string | null {
  try {
    return execFileSync(command, args, {
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['ignore', 'pipe', 'ignore'],
      env: getShellEnv(),
    }).trim() || null
  } catch {
    return null
  }
}

function resolveOpenClawBinary(): string | null {
  return runCommand('/bin/zsh', ['-lc', 'command -v openclaw'])
}

function detectCliInstallSource(cliPath: string | null): string | null {
  if (!cliPath) return null

  try {
    const resolved = realpathSync(cliPath)
    if (resolved.includes('/node_modules/openclaw/')) {
      return 'Global Node install'
    }
    if (resolved.includes('/Cellar/openclaw/')) {
      return 'Homebrew install'
    }
    return 'Executable on PATH'
  } catch {
    return 'Executable on PATH'
  }
}

export function getOpenClawEnvironmentSnapshot(fallbackGatewayUrl?: string | null): OpenClawEnvironmentSnapshot {
  const configPath = join(homedir(), '.openclaw', 'openclaw.json')
  const workspacePath = join(homedir(), '.openclaw', 'workspace')
  const cliPath = resolveOpenClawBinary()
  const cliVersion = cliPath ? runCommand(cliPath, ['--version']) : null
  const cliInstallSource = detectCliInstallSource(cliPath)
  const brewPath = runCommand('/bin/zsh', ['-lc', 'command -v brew'])
  const npmPath = runCommand('/bin/zsh', ['-lc', 'command -v npm'])
  const machineName = runCommand('/usr/sbin/scutil', ['--get', 'ComputerName']) || hostname()
  const hasConfig = existsSync(configPath)
  const hasWorkspace = existsSync(workspacePath)

  let status: Record<string, unknown> | null = null
  if (cliPath) {
    const raw = runCommand(cliPath, ['status', '--json'])
    if (raw) {
      try {
        status = JSON.parse(raw) as Record<string, unknown>
      } catch {
        status = null
      }
    }
  }

  const gateway = (status?.gateway && typeof status.gateway === 'object') ? status.gateway as Record<string, unknown> : {}
  const gatewayService = (status?.gatewayService && typeof status.gatewayService === 'object') ? status.gatewayService as Record<string, unknown> : {}
  const agents = (status?.agents && typeof status.agents === 'object') ? status.agents as Record<string, unknown> : {}
  const sessions = (status?.sessions && typeof status.sessions === 'object') ? status.sessions as Record<string, unknown> : {}
  const defaults = (sessions.defaults && typeof sessions.defaults === 'object') ? sessions.defaults as Record<string, unknown> : {}
  const heartbeat = (status?.heartbeat && typeof status.heartbeat === 'object') ? status.heartbeat as Record<string, unknown> : {}
  const update = (status?.update && typeof status.update === 'object') ? status.update as Record<string, unknown> : {}
  const registry = (update.registry && typeof update.registry === 'object') ? update.registry as Record<string, unknown> : {}

  const serviceInstalled = gatewayService.installed === true
  const serviceStatus = readString(gatewayService.runtimeShort) || readString(gatewayService.loadedText) || null

  return {
    machineName,
    cliInstalled: Boolean(cliPath),
    cliPath,
    cliVersion,
    cliInstallSource,
    brewInstalled: Boolean(brewPath),
    brewPath,
    npmInstalled: Boolean(npmPath),
    npmPath,
    configPath,
    hasConfig,
    workspacePath,
    hasWorkspace,
    needsOnboarding: Boolean(cliPath) && (!hasConfig || !hasWorkspace),
    gatewayUrl: readString(gateway.url) || fallbackGatewayUrl || 'ws://127.0.0.1:18789',
    gatewayReachable: gateway.reachable === true,
    gatewayError: readString(gateway.error),
    gatewayServiceInstalled: serviceInstalled,
    gatewayServiceStatus: serviceStatus,
    defaultAgentId: readString(heartbeat.defaultAgentId) || readString(agents.defaultId) || 'main',
    defaultModel: readString(defaults.model),
    bootstrapPending: Number(agents.bootstrapPendingCount || 0) > 0,
    latestVersion: readString(registry.latestVersion),
    installCommand: brewPath ? 'brew install openclaw' : npmPath ? 'npm install -g openclaw' : 'See docs for install options',
    onboardCommand: 'openclaw onboard',
    configureCommand: 'openclaw configure --section workspace --section model --section gateway --section skills',
    gatewayStartCommand: serviceInstalled ? 'openclaw gateway start' : 'openclaw gateway run --force',
    docsUrl: 'https://docs.openclaw.ai/cli',
    onboardDocsUrl: 'https://docs.openclaw.ai/cli/onboard',
    configureDocsUrl: 'https://docs.openclaw.ai/cli/configure',
    gatewayDocsUrl: 'https://docs.openclaw.ai/cli/gateway',
  }
}
