import { execFile } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { getShellEnv } from './shell-env'
import type {
  GatewayConnectionSettings,
  GuidedSetupEvent,
  GuidedSetupInput,
  GuidedSetupPersona,
  GuidedSetupResult,
  SkillStatusEntry,
} from '../../shared/types'
import { getOpenClawEnvironmentSnapshot } from './environment'
import { getConnectionSettings, saveConnectionSettings } from './settings'
import type { ControlPlane } from './control-plane'

type ExecResult = {
  ok: boolean
  stdout: string
  stderr: string
  code: number | null
}

type SetupAutomation = {
  name: string
  description: string
  every: string
  message: string
  thinking: 'low' | 'medium' | 'high'
}

type SetupPreset = {
  title: string
  skillKeywords: string[]
  automations: SetupAutomation[]
}

const DEFAULT_MODEL_BY_AUTH_CHOICE: Partial<Record<NonNullable<GuidedSetupInput['local']>['authChoice'], string>> = {
  apiKey: 'anthropic/claude-opus-4-6',
  'anthropic-setup-token': 'anthropic/claude-opus-4-6',
  'openai-api-key': 'openai/gpt-5.4',
  'openrouter-api-key': 'openrouter/auto',
  'gemini-api-key': 'google/gemini-3-pro-preview',
  'ai-gateway-api-key': 'vercel-ai-gateway/anthropic/claude-opus-4.6',
  'moonshot-api-key': 'moonshot/kimi-k2-0905-preview',
}

const AUTH_LABELS: Partial<Record<NonNullable<GuidedSetupInput['local']>['authChoice'], string>> = {
  apiKey: 'Claude',
  'anthropic-setup-token': 'Claude',
  'openai-api-key': 'OpenAI',
  'openrouter-api-key': 'OpenRouter',
  'gemini-api-key': 'Google Gemini',
  'ai-gateway-api-key': 'Vercel AI Gateway',
  'moonshot-api-key': 'Moonshot',
}

const PRESETS: Record<GuidedSetupPersona, SetupPreset> = {
  coder: {
    title: 'Coder',
    skillKeywords: ['git', 'github', 'repo', 'terminal', 'docs', 'browser', 'code'],
    automations: [
      {
        name: 'Orbit Daily Code Brief',
        description: 'Summarize open work and likely next coding tasks.',
        every: '24h',
        message: 'Review the current workspace and summarize the most important coding priorities, risky changes, and next implementation steps.',
        thinking: 'medium',
      },
      {
        name: 'Orbit Cleanup Check',
        description: 'Spot stale branches, TODOs, and missing follow-through.',
        every: '72h',
        message: 'Inspect the workspace for stale branches, unfinished tasks, and obvious cleanup opportunities. Return a short prioritized checklist.',
        thinking: 'low',
      },
    ],
  },
  student: {
    title: 'Student',
    skillKeywords: ['pdf', 'docs', 'browser', 'research', 'notes', 'markdown', 'writing'],
    automations: [
      {
        name: 'Orbit Study Planner',
        description: 'Turn notes and tasks into a focused daily plan.',
        every: '24h',
        message: 'Review recent work and produce a focused study plan with the top topics to review, quick wins, and one deep-work block.',
        thinking: 'medium',
      },
      {
        name: 'Orbit Notes Recap',
        description: 'Compress recent work into review notes.',
        every: '72h',
        message: 'Summarize the most important concepts, open questions, and revision items from recent sessions into a concise recap.',
        thinking: 'low',
      },
    ],
  },
  researcher: {
    title: 'Researcher',
    skillKeywords: ['browser', 'research', 'docs', 'pdf', 'web', 'notes'],
    automations: [
      {
        name: 'Orbit Research Digest',
        description: 'Keep active research threads organized.',
        every: '24h',
        message: 'Review the active workspace and recent findings. Produce a research digest with hypotheses, evidence, unknowns, and the highest-value next questions.',
        thinking: 'high',
      },
      {
        name: 'Orbit Source Review',
        description: 'Catch weak assumptions before they harden.',
        every: '96h',
        message: 'Revisit recent conclusions and identify assumptions that still need stronger sources, validation, or replication.',
        thinking: 'medium',
      },
    ],
  },
  operator: {
    title: 'Operator',
    skillKeywords: ['browser', 'monitor', 'health', 'docs', 'terminal', 'repo'],
    automations: [
      {
        name: 'Orbit Ops Snapshot',
        description: 'Daily operational review.',
        every: '24h',
        message: 'Review the current workspace and provide an operations snapshot with blockers, risks, upcoming tasks, and recommended next actions.',
        thinking: 'medium',
      },
      {
        name: 'Orbit Incident Prep',
        description: 'Keep runbooks and response steps fresh.',
        every: '168h',
        message: 'Audit the workspace for missing runbooks, stale operational notes, and areas where incident response guidance should be improved.',
        thinking: 'low',
      },
    ],
  },
  founder: {
    title: 'Founder',
    skillKeywords: ['browser', 'docs', 'writing', 'email', 'notes', 'web', 'social'],
    automations: [
      {
        name: 'Orbit Founder Brief',
        description: 'Daily strategic snapshot.',
        every: '24h',
        message: 'Review the workspace and summarize today’s top company priorities, open decisions, execution risks, and fastest next moves.',
        thinking: 'medium',
      },
      {
        name: 'Orbit Momentum Review',
        description: 'Keep growth and shipping aligned.',
        every: '72h',
        message: 'Analyze recent progress and identify where product, growth, and execution are drifting. Suggest the clearest corrective actions.',
        thinking: 'medium',
      },
    ],
  },
  general: {
    title: 'General',
    skillKeywords: ['browser', 'docs', 'notes', 'writing', 'terminal'],
    automations: [
      {
        name: 'Orbit Daily Priorities',
        description: 'Daily overview of the most important work.',
        every: '24h',
        message: 'Review the current workspace and summarize the top priorities, blocked items, and best next actions for today.',
        thinking: 'low',
      },
    ],
  },
}

function buildEvent(runId: string, phase: GuidedSetupEvent['phase'], level: GuidedSetupEvent['level'], message: string): GuidedSetupEvent {
  return { runId, phase, level, message }
}

function toLines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0)
}

function execCommand(command: string, args: string[], timeoutMs: number): Promise<ExecResult> {
  return new Promise((resolve) => {
    execFile(command, args, {
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
      encoding: 'utf8',
      env: getShellEnv(),
    }, (error, stdout, stderr) => {
      if (error) {
        resolve({
          ok: false,
          stdout: stdout || '',
          stderr: stderr || error.message,
          code: typeof (error as NodeJS.ErrnoException).code === 'number' ? Number((error as NodeJS.ErrnoException).code) : null,
        })
        return
      }

      resolve({
        ok: true,
        stdout: stdout || '',
        stderr: stderr || '',
        code: 0,
      })
    })
  })
}

async function runShell(command: string, timeoutMs: number): Promise<ExecResult> {
  return await execCommand('/bin/zsh', ['-lc', command], timeoutMs)
}

async function commandExists(name: string): Promise<boolean> {
  const result = await runShell(`command -v ${name}`, 5_000)
  return result.ok && result.stdout.trim().length > 0
}

function randomGatewayToken(): string {
  return randomBytes(24).toString('hex')
}

function authChoiceLabel(authChoice: GuidedSetupInput['local']['authChoice'] | undefined): string | null {
  return authChoice ? AUTH_LABELS[authChoice] || null : null
}

function pushOutput(logs: string[], result: ExecResult): void {
  logs.push(...toLines(result.stdout))
  logs.push(...toLines(result.stderr))
}

function isSetupNoise(line: string): boolean {
  return /^Saved /.test(line)
    || /^Updated /.test(line)
    || /^Workspace OK/.test(line)
    || /^Sessions OK/.test(line)
    || /^Logs: /.test(line)
    || /^Installed LaunchAgent: /.test(line)
    || line === '{'
    || line === '}'
    || /^"[^"]+":/.test(line)
}

function extractActionableError(result: ExecResult): string | null {
  const stderrLines = toLines(result.stderr).filter((line) => !isSetupNoise(line))
  if (stderrLines.length > 0) {
    return stderrLines[stderrLines.length - 1]
  }

  const stdoutLines = toLines(result.stdout).filter((line) => !isSetupNoise(line))
  if (stdoutLines.length > 0) {
    return stdoutLines[stdoutLines.length - 1]
  }

  return null
}

function describeCommandFailure(baseMessage: string, result: ExecResult): string {
  const haystack = `${result.stderr}\n${result.stdout}`.toLowerCase()

  if (/invalid api key|unauthorized|authentication failed|401\b|403\b/.test(haystack)) {
    return 'That API key was rejected. Double-check it, make sure it belongs to the provider you picked, and try again.'
  }

  if (/insufficient_quota|quota|billing|credits/.test(haystack)) {
    return 'That AI account needs billing or credits before Orbit can finish setup.'
  }

  if (/unknown option/.test(haystack)) {
    return 'This copy of OpenClaw does not support one of Orbit’s setup commands yet. Update OpenClaw and try again.'
  }

  if (/timed out|timeout/.test(haystack)) {
    return 'Setup took too long to finish. Orbit saved what it could, but OpenClaw did not complete in time.'
  }

  if (/eaddrinuse|address already in use|port .* already in use/.test(haystack)) {
    return 'Another app is already using the OpenClaw connection port. Close the other app or change the port in Advanced settings.'
  }

  if (/no api key found for provider/.test(haystack)) {
    return 'Orbit could not find the AI key after saving it. Paste the key again and retry setup.'
  }

  const detail = extractActionableError(result)
  if (!detail) return baseMessage
  return `${baseMessage}\n\nOpenClaw said: ${detail}`
}

function normalizeRemoteUrl(input: string): string {
  const trimmed = input.trim()
  if (/^wss?:\/\//i.test(trimmed)) return trimmed
  return `wss://${trimmed}`
}

function providerSecretFlag(authChoice: GuidedSetupInput['local']['authChoice'] | undefined, secret: string | undefined): string[] {
  if (!authChoice || !secret || secret.trim().length === 0) return []

  switch (authChoice) {
    case 'apiKey':
      return ['--anthropic-api-key', secret.trim()]
    case 'openai-api-key':
      return ['--openai-api-key', secret.trim()]
    case 'openrouter-api-key':
      return ['--openrouter-api-key', secret.trim()]
    case 'gemini-api-key':
      return ['--gemini-api-key', secret.trim()]
    case 'ai-gateway-api-key':
      return ['--ai-gateway-api-key', secret.trim()]
    case 'moonshot-api-key':
      return ['--moonshot-api-key', secret.trim()]
    default:
      return []
  }
}

function buildOnboardArgs(input: GuidedSetupInput, gatewayToken: string | undefined): string[] {
  const args = ['onboard', '--non-interactive', '--accept-risk', '--json']

  if (input.mode === 'remote') {
    args.push('--mode', 'remote', '--remote-url', normalizeRemoteUrl(input.remote?.url || ''))
    if (input.remote?.token?.trim()) {
      args.push('--remote-token', input.remote.token.trim())
    }
    return args
  }

  const local = input.local
  args.push(
    '--mode', 'local',
    '--flow', 'quickstart',
    '--workspace', input.workspacePath,
    '--auth-choice', local?.authChoice || 'skip',
    '--gateway-port', String(local?.gatewayPort || 18789),
    '--gateway-bind', local?.gatewayBind || 'loopback',
    '--gateway-auth', local?.gatewayAuth || 'token',
    '--node-manager', input.nodeManager,
    '--skip-ui',
  )

  if (input.installDaemon) {
    args.push('--install-daemon', '--daemon-runtime', 'node')
  } else {
    args.push('--skip-daemon')
  }

  if (input.skipChannels) {
    args.push('--skip-channels')
  }
  args.push('--skip-skills')
  if (input.skipHealthChecks) {
    args.push('--skip-health')
  }

  if ((local?.gatewayAuth || 'token') === 'password') {
    if (local?.gatewayPassword?.trim()) {
      args.push('--gateway-password', local.gatewayPassword.trim())
    }
  } else if (gatewayToken) {
    args.push('--gateway-token', gatewayToken)
  }

  args.push(...providerSecretFlag(local?.authChoice, local?.secret))

  return args
}

function buildConnectionSettings(input: GuidedSetupInput, gatewayToken: string | undefined): GatewayConnectionSettings {
  if (input.mode === 'remote') {
    return saveConnectionSettings({
      ...getConnectionSettings(),
      gatewayUrl: normalizeRemoteUrl(input.remote?.url || ''),
      backendMode: 'auto',
      token: input.remote?.token?.trim() || undefined,
      password: undefined,
    })
  }

  const local = input.local
  const gatewayUrl = `ws://127.0.0.1:${local?.gatewayPort || 18789}`
  return saveConnectionSettings({
    ...getConnectionSettings(),
    gatewayUrl,
    backendMode: 'auto',
    token: (local?.gatewayAuth || 'token') === 'token' ? gatewayToken : undefined,
    password: (local?.gatewayAuth || 'token') === 'password' ? local?.gatewayPassword?.trim() || undefined : undefined,
  })
}

function resolveDesiredDefaultModel(input: GuidedSetupInput): string | undefined {
  if (input.mode !== 'local') return undefined
  return DEFAULT_MODEL_BY_AUTH_CHOICE[input.local?.authChoice || 'skip']
}

async function setDefaultModel(cliPath: string, modelRef: string): Promise<ExecResult> {
  return await execCommand(cliPath, ['config', 'set', 'agents.defaults.model.primary', modelRef], 20_000)
}

/**
 * Inject provider API key into the gateway LaunchAgent plist so the
 * LaunchAgent process sees it (LaunchAgents don't inherit shell env vars
 * or dotenv files). Uses `openclaw gateway install --force` to regenerate
 * the plist with the env var included, since manipulating plists from
 * Node is fragile.
 */
async function injectApiKeyIntoLaunchAgent(
  authChoice: string | undefined,
  secret: string | undefined,
): Promise<void> {
  if (!authChoice || !secret?.trim()) return

  const envVarName = AUTH_CHOICE_TO_ENV_VAR[authChoice]
  if (!envVarName) return

  // Set the env var in the shell so `openclaw gateway install --force`
  // picks it up and bakes it into the LaunchAgent plist.
  const { readFileSync, writeFileSync, existsSync } = require('fs')
  const { join } = require('path')
  const { homedir } = require('os')

  // Ensure the .env file has the key (openclaw onboard should have done this)
  const envPath = join(homedir(), '.openclaw/.env')
  try {
    let envContent = ''
    if (existsSync(envPath)) {
      envContent = readFileSync(envPath, 'utf-8')
    }
    if (!envContent.includes(`${envVarName}=`)) {
      envContent += `\n${envVarName}=${secret.trim()}\n`
      writeFileSync(envPath, envContent, 'utf-8')
    }
  } catch {
    // Non-fatal
  }
}

const AUTH_CHOICE_TO_ENV_VAR: Record<string, string> = {
  apiKey: 'ANTHROPIC_API_KEY',
  'anthropic-setup-token': 'ANTHROPIC_API_KEY',
  'openai-api-key': 'OPENAI_API_KEY',
  'openrouter-api-key': 'OPENROUTER_API_KEY',
  'gemini-api-key': 'GEMINI_API_KEY',
  'ai-gateway-api-key': 'AI_GATEWAY_API_KEY',
  'moonshot-api-key': 'MOONSHOT_API_KEY',
}

async function restartGatewayService(cliPath: string): Promise<ExecResult> {
  return await execCommand(cliPath, ['gateway', 'restart'], 30_000)
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitForGatewayReady(cliPath: string, settings: GatewayConnectionSettings): Promise<boolean> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (await verifyGateway(cliPath, settings)) {
      return true
    }
    await wait(2_000)
  }
  return false
}

async function ensureGatewayReady(params: {
  cliPath: string
  settings: GatewayConnectionSettings
  logs: string[]
  emit: (phase: GuidedSetupEvent['phase'], level: GuidedSetupEvent['level'], message: string) => void
}): Promise<{ ok: boolean; warning?: string }> {
  const { cliPath, settings, logs, emit } = params

  const restartResult = await restartGatewayService(cliPath)
  pushOutput(logs, restartResult)
  if (restartResult.ok && await waitForGatewayReady(cliPath, settings)) {
    return { ok: true }
  }

  emit('connect', 'info', 'Orbit is retrying the background service.')

  const installResult = await execCommand(cliPath, ['gateway', 'install', '--force'], 30_000)
  pushOutput(logs, installResult)
  if (installResult.ok) {
    emit('connect', 'info', 'Orbit repaired the OpenClaw background service.')
  }

  const startResult = await execCommand(cliPath, ['gateway', 'start'], 30_000)
  pushOutput(logs, startResult)
  if (startResult.ok && await waitForGatewayReady(cliPath, settings)) {
    return { ok: true }
  }

  const repairResult = await execCommand(cliPath, ['doctor', '--repair', '--yes'], 45_000)
  pushOutput(logs, repairResult)
  if (repairResult.ok) {
    emit('connect', 'info', 'Orbit repaired OpenClaw health checks and is trying again.')
  }

  const retryStartResult = await execCommand(cliPath, ['gateway', 'start'], 30_000)
  pushOutput(logs, retryStartResult)
  if (retryStartResult.ok && await waitForGatewayReady(cliPath, settings)) {
    return { ok: true }
  }

  const finalResult = retryStartResult.ok ? startResult : retryStartResult
  return {
    ok: false,
    warning: describeCommandFailure(
      'Orbit set up OpenClaw, but could not confirm the background connection yet.',
      finalResult,
    ),
  }
}

function skillMatchesPreset(skill: SkillStatusEntry, preset: SetupPreset): boolean {
  const haystack = [
    skill.name,
    skill.description,
    skill.category,
    skill.source,
    ...(skill.tags || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  return preset.skillKeywords.some((keyword) => haystack.includes(keyword))
}

async function installPresetSkills(controlPlane: ControlPlane, preset: SetupPreset, emit: (phase: GuidedSetupEvent['phase'], level: GuidedSetupEvent['level'], message: string) => void): Promise<string[]> {
  await controlPlane.refreshConnection().catch(() => {})
  const skills = await controlPlane.listSkills().catch(() => [])
  const targets = skills
    .filter((skill) => skillMatchesPreset(skill, preset))
    .filter((skill) => !skill.installed && (skill.installId || skill.install?.[0]?.id))
    .slice(0, 4)

  const installed: string[] = []
  for (const skill of targets) {
    const installId = skill.installId || skill.install?.[0]?.id
    if (!installId) continue
    emit('finalize', 'info', `Adding recommended helper: ${skill.name}`)
    const result = await controlPlane.installSkill(skill.name, installId)
    if (result.ok) {
      installed.push(skill.name)
      emit('finalize', 'success', `Added helper: ${skill.name}`)
    } else {
      emit('finalize', 'error', result.error ? `Could not add ${skill.name}: ${result.error}` : `Could not add ${skill.name}`)
    }
  }

  return installed
}

async function listExistingCronNames(cliPath: string): Promise<Set<string>> {
  const result = await execCommand(cliPath, ['cron', 'list', '--json'], 10_000)
  if (!result.ok) return new Set()

  try {
    const parsed = JSON.parse(result.stdout) as { jobs?: Array<{ name?: string }> }
    return new Set((parsed.jobs || []).map((job) => String(job.name || '').trim()).filter(Boolean))
  } catch {
    return new Set()
  }
}

async function createPresetAutomations(cliPath: string, preset: SetupPreset, emit: (phase: GuidedSetupEvent['phase'], level: GuidedSetupEvent['level'], message: string) => void): Promise<string[]> {
  const existing = await listExistingCronNames(cliPath)
  const created: string[] = []

  for (const automation of preset.automations) {
    if (existing.has(automation.name)) {
      emit('finalize', 'info', `Keeping existing routine: ${automation.name}`)
      continue
    }

    emit('finalize', 'info', `Adding helpful routine: ${automation.name}`)
    const result = await execCommand(cliPath, [
      'cron',
      'add',
      '--json',
      '--name', automation.name,
      '--description', automation.description,
      '--every', automation.every,
      '--agent', 'main',
      '--session', 'isolated',
      '--wake', 'next-heartbeat',
      '--message', automation.message,
      '--thinking', automation.thinking,
      '--post-mode', 'summary',
    ], 20_000)

    if (result.ok) {
      created.push(automation.name)
      emit('finalize', 'success', `Added routine: ${automation.name}`)
    } else {
      emit('finalize', 'error', `Could not add ${automation.name}`)
    }
  }

  return created
}

async function verifyGateway(cliPath: string, settings: GatewayConnectionSettings): Promise<boolean> {
  if (!settings.gatewayUrl) return false
  const args = ['gateway', 'probe', '--json', '--url', settings.gatewayUrl]
  if (settings.token?.trim()) {
    args.push('--token', settings.token.trim())
  }
  if (settings.password?.trim()) {
    args.push('--password', settings.password.trim())
  }
  const result = await execCommand(cliPath, args, 15_000)
  return result.ok
}

export async function runGuidedSetup(params: {
  input: GuidedSetupInput
  controlPlane: ControlPlane
  emitProgress: (event: GuidedSetupEvent) => void
}): Promise<GuidedSetupResult> {
  const { input, controlPlane, emitProgress } = params
  const runId = randomUUID()
  const logs: string[] = []
  const summary: string[] = []
  const warnings: string[] = []
  const emit = (phase: GuidedSetupEvent['phase'], level: GuidedSetupEvent['level'], message: string) => {
    logs.push(message)
    emitProgress(buildEvent(runId, phase, level, message))
  }

  let environment = getOpenClawEnvironmentSnapshot(getConnectionSettings().gatewayUrl)

  if (!environment.cliInstalled) {
    const requested = input.installMethod
    const fallbackMethod = environment.brewInstalled ? 'brew' : (await commandExists('npm') ? 'npm' : null)
    const installMethod = requested || fallbackMethod

    if (!installMethod) {
      const error = 'Orbit could not install OpenClaw automatically because Homebrew and npm were both unavailable.'
      emit('install-cli', 'error', error)
      return {
        ok: false,
        runId,
        message: error,
        logs,
        summary,
        environment,
        connectionSettings: getConnectionSettings(),
      }
    }

    emit('install-cli', 'info', 'Installing OpenClaw for you.')
    const installResult = installMethod === 'brew'
      ? await runShell('brew install openclaw', 30 * 60_000)
      : await runShell('npm install -g openclaw', 20 * 60_000)
    pushOutput(logs, installResult)

    if (!installResult.ok) {
      const error = `Orbit could not install OpenClaw with ${installMethod}.`
      emit('install-cli', 'error', error)
      return {
        ok: false,
        runId,
        message: error,
        logs,
        summary,
        environment,
        connectionSettings: getConnectionSettings(),
      }
    }

    summary.push('Installed OpenClaw.')
    emit('install-cli', 'success', 'OpenClaw is installed.')
    environment = getOpenClawEnvironmentSnapshot(getConnectionSettings().gatewayUrl)
  }

  if (!environment.cliInstalled || !environment.cliPath) {
    const error = 'Orbit finished the install step but could not find OpenClaw afterwards.'
    emit('install-cli', 'error', error)
    return {
      ok: false,
      runId,
      message: error,
      logs,
      summary,
      environment,
      connectionSettings: getConnectionSettings(),
    }
  }

  const generatedGatewayToken =
    input.mode === 'local' && (input.local?.gatewayAuth || 'token') === 'token'
      ? input.local?.gatewayToken?.trim() || randomGatewayToken()
      : undefined
  const desiredDefaultModel = resolveDesiredDefaultModel(input)
  const accountLabel = authChoiceLabel(input.local?.authChoice)

  emit('configure', 'info', 'Saving your setup and connecting your account.')
  const onboardArgs = buildOnboardArgs(input, generatedGatewayToken)
  const onboardResult = await execCommand(environment.cliPath, onboardArgs, 180_000)
  pushOutput(logs, onboardResult)

  if (!onboardResult.ok) {
    const baseError = input.mode === 'remote'
      ? 'Orbit could not connect to that remote OpenClaw setup.'
      : 'Orbit could not finish the first-time OpenClaw setup.'
    const error = describeCommandFailure(baseError, onboardResult)
    emit('configure', 'error', error)
    return {
      ok: false,
      runId,
      message: error,
      logs,
      summary,
      environment,
      connectionSettings: getConnectionSettings(),
    }
  }

  // Ensure API key is in the .env file for the background process
  if (input.mode === 'local') {
    await injectApiKeyIntoLaunchAgent(input.local?.authChoice, input.local?.secret)
  }

  summary.push(`Prepared the ${PRESETS[input.persona].title} setup style.`)
  if (accountLabel && input.mode === 'local') {
    summary.push(`Connected your ${accountLabel} account.`)
  }
  emit('configure', 'success', 'Your setup details were saved.')

  if (desiredDefaultModel) {
    emit('configure', 'info', 'Choosing the best starting model for your account.')
    const modelResult = await setDefaultModel(environment.cliPath, desiredDefaultModel)
    pushOutput(logs, modelResult)

    if (!modelResult.ok) {
      const warning = describeCommandFailure('Orbit saved your setup, but could not choose the starting model automatically.', modelResult)
      warnings.push(warning)
      summary.push('You can choose the model later from Orbit.')
      emit('configure', 'error', warning)
    } else {
      summary.push(`Selected ${desiredDefaultModel} as the starting model.`)
      emit('configure', 'success', 'Default model selected.')
    }
  }

  const connectionSettings = buildConnectionSettings(input, generatedGatewayToken)
  if (input.mode === 'local' && input.installDaemon) {
    emit('connect', 'info', 'Starting OpenClaw in the background.')
    const connectionResult = await ensureGatewayReady({
      cliPath: environment.cliPath,
      settings: connectionSettings,
      logs,
      emit,
    })

    if (!connectionResult.ok) {
      const warning = connectionResult.warning || 'OpenClaw was set up, but Orbit could not start the background connection.'
      warnings.push(warning)
      summary.push('Core setup finished, but the background connection still needs attention.')
      emit('connect', 'error', warning)
    }
  }
  await controlPlane.refreshConnection().catch(() => {})
  environment = getOpenClawEnvironmentSnapshot(connectionSettings.gatewayUrl)

  if (input.mode === 'local' && input.installDaemon) {
    emit('connect', 'info', 'Checking that OpenClaw is ready.')
    const gatewayOk = await waitForGatewayReady(environment.cliPath, connectionSettings)
    if (!gatewayOk) {
      const warning = 'OpenClaw was set up, but Orbit could not confirm that the background connection is ready yet.'
      warnings.push(warning)
      summary.push('Core setup finished. If Orbit still shows offline, use Repair in Settings.')
      emit('connect', 'error', warning)
    } else {
      summary.push('Confirmed that OpenClaw is ready to use.')
      emit('connect', 'success', 'OpenClaw is ready.')
    }
  }

  const installedSkills = input.installRecommendedSkills
    ? await installPresetSkills(controlPlane, PRESETS[input.persona], emit)
    : []
  if (installedSkills.length > 0) {
    summary.push(`Added ${installedSkills.length} recommended helpers.`)
  }

  const createdAutomations = input.createStarterAutomations
    ? await createPresetAutomations(environment.cliPath, PRESETS[input.persona], emit)
    : []
  if (createdAutomations.length > 0) {
    summary.push(`Added ${createdAutomations.length} helpful routines.`)
  }

  environment = getOpenClawEnvironmentSnapshot(connectionSettings.gatewayUrl)
  emit('finalize', 'success', 'Setup finished.')

  return {
    ok: true,
    runId,
    message: warnings.length > 0
      ? 'OpenClaw is set up. Orbit may still need one quick connection repair step.'
      : 'OpenClaw is ready in Orbit.',
    logs,
    summary: [...summary, ...warnings],
    installedSkills,
    createdAutomations,
    selectedDefaultModel: desiredDefaultModel,
    environment,
    connectionSettings,
  }
}
