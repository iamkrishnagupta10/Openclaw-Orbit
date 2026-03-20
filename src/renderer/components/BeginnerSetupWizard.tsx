import React, { useEffect, useMemo, useState } from 'react'
import {
  ArrowSquareOut,
  CheckCircle,
  Code,
  GlobeHemisphereWest,
  GraduationCap,
  HeadCircuit,
  Lightning,
  RocketLaunch,
  ShieldCheck,
  Sparkle,
  SpinnerGap,
  Wrench,
} from '@phosphor-icons/react'
import type {
  GuidedSetupAuthChoice,
  GuidedSetupEvent,
  GuidedSetupInput,
  GuidedSetupInstallMethod,
  GuidedSetupPersona,
  OpenClawEnvironmentSnapshot,
} from '../../shared/types'
import {
  loadOrbitOnboardingProfile,
  saveOrbitOnboardingProfile,
  type OrbitAutonomyLevel,
  type OrbitBrowserPreference,
} from '../onboardingProfile'
import { useSessionStore } from '../stores/sessionStore'
import { useColors } from '../theme'

type BeginnerDraft = {
  assistantName: string
  persona: GuidedSetupPersona
  mode: 'local' | 'remote'
  installMethod?: GuidedSetupInstallMethod
  workspacePath: string
  authChoice: GuidedSetupAuthChoice
  secret: string
  remoteUrl: string
  remoteToken: string
  installDaemon: boolean
  installRecommendedSkills: boolean
  createStarterAutomations: boolean
  permissionMode: 'ask' | 'auto'
  autonomyLevel: OrbitAutonomyLevel
  preferredBrowser: OrbitBrowserPreference
  selectedApps: string[]
  showAdvanced: boolean
}

type PersonaOption = {
  id: GuidedSetupPersona
  title: string
  summary: string
  installFocus: string
  icon: React.ReactNode
}

type ProviderOption = {
  id: GuidedSetupAuthChoice
  title: string
  summary: string
  placeholder?: string
  dashboardUrl?: string
  docsUrl?: string
}

type BrowserOption = {
  id: OrbitBrowserPreference
  title: string
  summary: string
}

type AppOption = {
  id: string
  title: string
}

const DRAFT_STORAGE_KEY = 'openclaw-orbit.beginner-setup.v1'

const STEP_TITLES = [
  'Meet your helper',
  'Connect the brains',
  'Choose the rules',
  'Tell Orbit what you use',
  'Finish the setup',
] as const

const PERSONAS: PersonaOption[] = [
  {
    id: 'coder',
    title: 'Build software',
    summary: 'For coding, fixing bugs, shipping features, and working with repos.',
    installFocus: 'Adds a code-first helper pack and a stronger model default.',
    icon: <Code size={16} weight="fill" />,
  },
  {
    id: 'student',
    title: 'Study and learn',
    summary: 'For classes, notes, PDFs, revision, and turning hard topics into plain English.',
    installFocus: 'Adds note, document, and research helpers.',
    icon: <GraduationCap size={16} weight="fill" />,
  },
  {
    id: 'founder',
    title: 'Run a business',
    summary: 'For planning, writing, product work, and staying organized across many moving parts.',
    installFocus: 'Adds writing, research, and momentum-review helpers.',
    icon: <Lightning size={16} weight="fill" />,
  },
  {
    id: 'researcher',
    title: 'Research deeply',
    summary: 'For careful reading, source checking, long documents, and evidence-heavy work.',
    installFocus: 'Adds source review, browser, and document helpers.',
    icon: <GlobeHemisphereWest size={16} weight="fill" />,
  },
  {
    id: 'operator',
    title: 'Keep things running',
    summary: 'For maintenance, ops work, checklists, reports, and follow-through.',
    installFocus: 'Adds ops helpers and recurring check-in routines.',
    icon: <Wrench size={16} weight="fill" />,
  },
  {
    id: 'general',
    title: 'Everyday help',
    summary: 'For planning, writing, browsing, organizing, and general day-to-day support.',
    installFocus: 'Adds a balanced starter pack for normal daily use.',
    icon: <Sparkle size={16} weight="fill" />,
  },
]

const PROVIDERS: ProviderOption[] = [
  {
    id: 'openai-api-key',
    title: 'OpenAI',
    summary: 'A simple default for most people. Good for general use, writing, coding, and everyday help.',
    placeholder: 'Paste your OpenAI API key',
    dashboardUrl: 'https://platform.openai.com/api-keys',
    docsUrl: 'https://platform.openai.com/docs/overview',
  },
  {
    id: 'apiKey',
    title: 'Anthropic / Claude',
    summary: 'Great for long reasoning and code-heavy work if you already use Anthropic.',
    placeholder: 'Paste your Anthropic API key',
    dashboardUrl: 'https://console.anthropic.com/settings/keys',
    docsUrl: 'https://docs.anthropic.com/en/api/getting-started',
  },
  {
    id: 'openrouter-api-key',
    title: 'OpenRouter',
    summary: 'One key that can access many model providers in one place.',
    placeholder: 'Paste your OpenRouter API key',
    dashboardUrl: 'https://openrouter.ai/keys',
    docsUrl: 'https://openrouter.ai/docs/quickstart',
  },
  {
    id: 'gemini-api-key',
    title: 'Google Gemini',
    summary: 'Use this if you already have a Gemini key from Google AI Studio.',
    placeholder: 'Paste your Gemini API key',
    dashboardUrl: 'https://aistudio.google.com/app/apikey',
    docsUrl: 'https://ai.google.dev/gemini-api/docs',
  },
  {
    id: 'ai-gateway-api-key',
    title: 'Vercel AI Gateway',
    summary: 'Best when your team already routes models through Vercel.',
    placeholder: 'Paste your Vercel AI Gateway key',
    dashboardUrl: 'https://vercel.com/dashboard',
    docsUrl: 'https://vercel.com/docs/ai-gateway',
  },
  {
    id: 'skip',
    title: 'I will add this later',
    summary: 'Finish the machine setup now and connect an AI account later from Settings.',
  },
]

const AUTONOMY_OPTIONS: Array<{
  id: OrbitAutonomyLevel
  title: string
  summary: string
  permissionMode: 'ask' | 'auto'
}> = [
  {
    id: 'careful',
    title: 'Careful',
    summary: 'Ask me before actions. Best for first-time users and shared computers.',
    permissionMode: 'ask',
  },
  {
    id: 'balanced',
    title: 'Balanced',
    summary: 'Still asks before actions, but Orbit is tuned for smoother everyday use.',
    permissionMode: 'ask',
  },
  {
    id: 'full',
    title: 'Hands-off',
    summary: 'Let Orbit take action automatically. Best only if you are comfortable with that risk.',
    permissionMode: 'auto',
  },
]

const BROWSERS: BrowserOption[] = [
  { id: 'any', title: 'Whatever this Mac uses by default', summary: 'Orbit will keep it simple and use your normal browser.' },
  { id: 'safari', title: 'Safari', summary: 'Best if Safari is where you already live.' },
  { id: 'chrome', title: 'Chrome', summary: 'Best if Chrome is your main browser.' },
  { id: 'arc', title: 'Arc', summary: 'Best if you work in Arc.' },
  { id: 'brave', title: 'Brave', summary: 'Best if you prefer Brave.' },
  { id: 'firefox', title: 'Firefox', summary: 'Best if Firefox is your main browser.' },
  { id: 'edge', title: 'Microsoft Edge', summary: 'Best if you use Edge.' },
]

const APP_OPTIONS: AppOption[] = [
  { id: 'github', title: 'GitHub' },
  { id: 'gmail', title: 'Gmail' },
  { id: 'google-calendar', title: 'Google Calendar' },
  { id: 'google-docs', title: 'Google Docs' },
  { id: 'google-drive', title: 'Google Drive' },
  { id: 'notion', title: 'Notion' },
  { id: 'slack', title: 'Slack' },
  { id: 'discord', title: 'Discord' },
  { id: 'figma', title: 'Figma' },
  { id: 'linear', title: 'Linear' },
  { id: 'whatsapp', title: 'WhatsApp' },
  { id: 'x', title: 'X / Twitter' },
]

const PHASE_LABELS: Record<GuidedSetupEvent['phase'], string> = {
  'install-cli': 'Installing',
  configure: 'Connecting',
  connect: 'Starting',
  finalize: 'Finishing',
}

function readStoredDraft(): Partial<BeginnerDraft> | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as Partial<BeginnerDraft>
  } catch {
    return null
  }
}

function writeStoredDraft(draft: BeginnerDraft): void {
  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft))
  } catch {
    // ignore
  }
}

function humanPersonaTitle(persona: GuidedSetupPersona): string {
  return PERSONAS.find((entry) => entry.id === persona)?.title || 'Everyday help'
}

function humanBrowserTitle(browser: OrbitBrowserPreference): string {
  return BROWSERS.find((entry) => entry.id === browser)?.title || 'Default browser'
}

function humanAutonomyTitle(level: OrbitAutonomyLevel): string {
  return AUTONOMY_OPTIONS.find((entry) => entry.id === level)?.title || 'Balanced'
}

function permissionModeForAutonomy(level: OrbitAutonomyLevel): 'ask' | 'auto' {
  return AUTONOMY_OPTIONS.find((entry) => entry.id === level)?.permissionMode || 'ask'
}

function humanProviderTitle(choice: GuidedSetupAuthChoice): string {
  return PROVIDERS.find((entry) => entry.id === choice)?.title || 'AI account'
}

function summarizeApps(selectedApps: string[]): string {
  if (selectedApps.length === 0) return 'Nothing picked yet'
  const labels = APP_OPTIONS
    .filter((option) => selectedApps.includes(option.id))
    .map((option) => option.title)
  return labels.join(', ')
}

function buildInitialDraft(environment: OpenClawEnvironmentSnapshot): BeginnerDraft {
  const profile = loadOrbitOnboardingProfile()
  const stored = readStoredDraft()

  return {
    assistantName: stored?.assistantName?.trim() || profile?.assistantName || 'Orbit',
    persona: stored?.persona || profile?.persona || 'general',
    mode: stored?.mode || 'local',
    installMethod: stored?.installMethod || (environment.brewInstalled ? 'brew' : 'npm'),
    workspacePath: stored?.workspacePath || environment.workspacePath || `${environment.configPath.replace(/openclaw\.json$/, '')}workspace`,
    authChoice: stored?.authChoice || 'openai-api-key',
    secret: stored?.secret || '',
    remoteUrl: stored?.remoteUrl || '',
    remoteToken: stored?.remoteToken || '',
    installDaemon: stored?.installDaemon ?? true,
    installRecommendedSkills: stored?.installRecommendedSkills ?? true,
    createStarterAutomations: stored?.createStarterAutomations ?? true,
    autonomyLevel: stored?.autonomyLevel || profile?.autonomy || 'balanced',
    permissionMode: stored?.permissionMode
      || permissionModeForAutonomy((stored?.autonomyLevel || profile?.autonomy || 'balanced') as OrbitAutonomyLevel),
    preferredBrowser: stored?.preferredBrowser || profile?.browser || 'any',
    selectedApps: Array.isArray(stored?.selectedApps) ? stored.selectedApps.filter(Boolean) : (profile?.apps || []),
    showAdvanced: stored?.showAdvanced ?? false,
  }
}

function buildGuidedSetupInput(draft: BeginnerDraft): GuidedSetupInput {
  return {
    persona: draft.persona,
    installMethod: draft.installMethod,
    workspacePath: draft.workspacePath,
    mode: draft.mode,
    nodeManager: 'npm',
    installDaemon: draft.installDaemon,
    installRecommendedSkills: draft.installRecommendedSkills,
    createStarterAutomations: draft.createStarterAutomations,
    skipChannels: true,
    skipHealthChecks: false,
    local: draft.mode === 'local'
      ? {
          authChoice: draft.authChoice,
          secret: draft.secret.trim() || undefined,
          gatewayAuth: 'token',
          gatewayPort: 18789,
          gatewayBind: 'loopback',
        }
      : undefined,
    remote: draft.mode === 'remote'
      ? {
          url: draft.remoteUrl.trim(),
          token: draft.remoteToken.trim() || undefined,
        }
      : undefined,
  }
}

function profileSummaryMessage(draft: BeginnerDraft): string {
  const assistantName = draft.assistantName.trim() || 'Orbit'
  const lines = [
    `${assistantName} is ready.`,
    `Style: ${humanPersonaTitle(draft.persona)}`,
    `Safety: ${humanAutonomyTitle(draft.autonomyLevel)} (${draft.permissionMode === 'auto' ? 'automatic actions allowed' : 'ask before actions'})`,
    `Browser: ${humanBrowserTitle(draft.preferredBrowser)}`,
    `Apps: ${summarizeApps(draft.selectedApps)}`,
  ]
  return lines.join('\n')
}

function PrimaryButton({
  label,
  onClick,
  colors,
  busy = false,
  disabled = false,
}: {
  label: string
  onClick: () => void
  colors: ReturnType<typeof useColors>
  busy?: boolean
  disabled?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled || busy}
      className="inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-[12px] font-semibold"
      style={{
        background: disabled ? colors.btnDisabled : colors.accent,
        color: colors.textOnAccent,
        opacity: busy ? 0.9 : 1,
      }}
    >
      {busy ? <SpinnerGap size={13} className="animate-spin" /> : null}
      {label}
    </button>
  )
}

function SecondaryButton({
  label,
  onClick,
  colors,
  disabled = false,
  icon,
}: {
  label: string
  onClick: () => void
  colors: ReturnType<typeof useColors>
  disabled?: boolean
  icon?: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-[12px] font-medium"
      style={{
        background: colors.surfacePrimary,
        color: colors.textPrimary,
        border: `1px solid ${colors.containerBorder}`,
        opacity: disabled ? 0.55 : 1,
      }}
    >
      {icon}
      {label}
    </button>
  )
}

function TextField({
  value,
  onChange,
  placeholder,
  colors,
  type = 'text',
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  colors: ReturnType<typeof useColors>
  type?: 'text' | 'password'
}) {
  return (
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      type={type}
      style={{
        width: '100%',
        borderRadius: 16,
        border: `1px solid ${colors.inputBorder}`,
        background: colors.inputPillBg,
        color: colors.textPrimary,
        padding: '12px 14px',
        fontSize: 13,
        outline: 'none',
      }}
    />
  )
}

function StepPill({
  title,
  active,
  complete,
  colors,
}: {
  title: string
  active: boolean
  complete: boolean
  colors: ReturnType<typeof useColors>
}) {
  return (
    <div
      style={{
        flex: 1,
        borderRadius: 18,
        padding: 12,
        border: `1px solid ${active ? colors.tabActiveBorder : colors.containerBorder}`,
        background: active ? colors.surfacePrimary : colors.surfaceHover,
      }}
    >
      <div className="flex items-center gap-2">
        <div
          style={{
            width: 22,
            height: 22,
            borderRadius: 999,
            background: complete ? colors.statusCompleteBg : colors.accentLight,
            color: complete ? colors.statusComplete : colors.accent,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 11,
            fontWeight: 800,
            flexShrink: 0,
          }}
        >
          {complete ? <CheckCircle size={12} weight="fill" /> : null}
        </div>
        <div style={{ fontSize: 11, fontWeight: 700, color: colors.textPrimary }}>{title}</div>
      </div>
    </div>
  )
}

function ChoiceCard({
  title,
  summary,
  selected,
  onClick,
  colors,
  detail,
  icon,
}: {
  title: string
  summary: string
  selected: boolean
  onClick: () => void
  colors: ReturnType<typeof useColors>
  detail?: string
  icon?: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      style={{
        textAlign: 'left',
        borderRadius: 20,
        padding: 16,
        background: selected ? colors.accentLight : colors.surfaceHover,
        border: `1px solid ${selected ? colors.tabActiveBorder : colors.containerBorder}`,
      }}
    >
      <div className="flex items-center gap-2" style={{ color: selected ? colors.accent : colors.textPrimary }}>
        {icon}
        <div style={{ fontSize: 14, fontWeight: 800, color: colors.textPrimary }}>{title}</div>
      </div>
      <div style={{ fontSize: 11, lineHeight: 1.65, color: colors.textSecondary, marginTop: 8 }}>
        {summary}
      </div>
      {detail && (
        <div style={{ fontSize: 10, lineHeight: 1.6, color: colors.textTertiary, marginTop: 10 }}>
          {detail}
        </div>
      )}
    </button>
  )
}

function ToggleCard({
  title,
  summary,
  checked,
  onClick,
  colors,
}: {
  title: string
  summary: string
  checked: boolean
  onClick: () => void
  colors: ReturnType<typeof useColors>
}) {
  return (
    <button
      onClick={onClick}
      style={{
        width: '100%',
        textAlign: 'left',
        borderRadius: 18,
        padding: 14,
        background: checked ? colors.accentLight : colors.surfaceHover,
        border: `1px solid ${checked ? colors.tabActiveBorder : colors.containerBorder}`,
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: colors.textPrimary }}>{title}</div>
          <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 4 }}>{summary}</div>
        </div>
        <div style={{ color: checked ? colors.accent : colors.textTertiary, flexShrink: 0 }}>
          <CheckCircle size={16} weight={checked ? 'fill' : 'regular'} />
        </div>
      </div>
    </button>
  )
}

function AppChip({
  label,
  selected,
  onClick,
  colors,
}: {
  label: string
  selected: boolean
  onClick: () => void
  colors: ReturnType<typeof useColors>
}) {
  return (
    <button
      onClick={onClick}
      className="rounded-full px-3 py-1.5 text-[11px] font-medium"
      style={{
        background: selected ? colors.accentLight : colors.surfaceHover,
        color: selected ? colors.accent : colors.textPrimary,
        border: `1px solid ${selected ? colors.tabActiveBorder : colors.containerBorder}`,
      }}
    >
      {label}
    </button>
  )
}

function EventLog({
  events,
  colors,
}: {
  events: GuidedSetupEvent[]
  colors: ReturnType<typeof useColors>
}) {
  return (
    <div
      style={{
        borderRadius: 18,
        padding: 14,
        background: colors.codeBg,
        border: `1px solid ${colors.containerBorder}`,
        maxHeight: 220,
        overflowY: 'auto',
      }}
    >
      {events.length === 0 ? (
        <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary }}>
          Orbit is preparing the setup.
        </div>
      ) : events.map((event, index) => (
        <div key={`${event.runId}-${index}`} style={{ fontSize: 11, lineHeight: 1.65, color: colors.textSecondary }}>
          <span style={{ color: colors.textTertiary, marginRight: 6 }}>{PHASE_LABELS[event.phase]}</span>
          <span style={{ color: event.level === 'error' ? colors.statusError : event.level === 'success' ? colors.statusComplete : colors.textSecondary }}>
            {event.message}
          </span>
        </div>
      ))}
    </div>
  )
}

export function BeginnerSetupWizard() {
  const staticInfo = useSessionStore((s) => s.staticInfo)
  const initStaticInfo = useSessionStore((s) => s.initStaticInfo)
  const loadConnectionSettings = useSessionStore((s) => s.loadConnectionSettings)
  const loadMarketplace = useSessionStore((s) => s.loadMarketplace)
  const dismissWelcome = useSessionStore((s) => s.dismissWelcome)
  const setPreferredModel = useSessionStore((s) => s.setPreferredModel)
  const addSystemMessage = useSessionStore((s) => s.addSystemMessage)
  const setPermissionMode = useSessionStore((s) => s.setPermissionMode)
  const colors = useColors()
  const environment = staticInfo?.environment
  const [step, setStep] = useState(0)
  const [events, setEvents] = useState<GuidedSetupEvent[]>([])
  const [running, setRunning] = useState(false)
  const [resultMessage, setResultMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [detailLines, setDetailLines] = useState<string[]>([])
  const [complete, setComplete] = useState(false)
  const [draft, setDraft] = useState<BeginnerDraft | null>(environment ? buildInitialDraft(environment) : null)

  useEffect(() => {
    if (!environment || draft) return
    setDraft(buildInitialDraft(environment))
  }, [environment, draft])

  useEffect(() => {
    if (!draft) return
    writeStoredDraft(draft)
  }, [draft])

  useEffect(() => {
    return window.openclawUI.onGuidedSetupEvent((event) => {
      setEvents((current) => [...current, event])
    })
  }, [])

  const provider = useMemo(
    () => PROVIDERS.find((entry) => entry.id === draft?.authChoice) || PROVIDERS[0],
    [draft?.authChoice],
  )

  if (!environment || !draft) return null

  const isRemote = draft.mode === 'remote'

  const validateCurrentStep = (): string | null => {
    if (step === 0 && !draft.assistantName.trim()) {
      return 'Give your helper a name so the setup feels personal from the start.'
    }

    if (step === 1) {
      if (isRemote) {
        if (!draft.remoteUrl.trim()) {
          return 'Paste the address for the OpenClaw machine you already have.'
        }
      } else {
        if (!environment.cliInstalled && !draft.installMethod) {
          return 'Orbit needs Homebrew or npm so it can install OpenClaw for you.'
        }
        if (draft.authChoice !== 'skip' && !draft.secret.trim()) {
          return `Paste your ${provider.title} key so Orbit can finish the setup here in the app.`
        }
      }
    }

    if (step === 4 && !isRemote && !draft.workspacePath.trim()) {
      return 'Orbit needs a folder for OpenClaw files.'
    }

    return null
  }

  const goNext = () => {
    const nextError = validateCurrentStep()
    setErrorMessage(nextError)
    if (nextError) return
    setErrorMessage(null)
    setStep((current) => Math.min(STEP_TITLES.length - 1, current + 1))
  }

  const goBack = () => {
    setErrorMessage(null)
    setStep((current) => Math.max(0, current - 1))
  }

  const toggleApp = (appId: string) => {
    setDraft((current) => {
      if (!current) return current
      return {
        ...current,
        selectedApps: current.selectedApps.includes(appId)
          ? current.selectedApps.filter((entry) => entry !== appId)
          : [...current.selectedApps, appId],
      }
    })
  }

  const startSetup = async () => {
    const nextError = validateCurrentStep()
    setErrorMessage(nextError)
    if (nextError) return

    setRunning(true)
    setEvents([])
    setResultMessage(null)
    setDetailLines([])
    setComplete(false)
    setErrorMessage(null)

    try {
      const result = await window.openclawUI.startGuidedSetup(buildGuidedSetupInput(draft))
      await initStaticInfo()
      await loadConnectionSettings()
      await loadMarketplace(true).catch(() => {})

      if (result.selectedDefaultModel) {
        await setPreferredModel(result.selectedDefaultModel).catch(() => {})
      }

      setPermissionMode(draft.permissionMode)
      saveOrbitOnboardingProfile({
        agentName: draft.assistantName.trim(),
        autonomy: draft.autonomyLevel,
        browser: draft.preferredBrowser,
        apps: draft.selectedApps,
      })

      if (result.ok) {
        addSystemMessage(profileSummaryMessage(draft))
        setResultMessage(result.message)
        setDetailLines(result.summary || [])
        setComplete(true)
        return
      }

      setResultMessage(result.message)
      setDetailLines((result.logs || []).slice(-8))
      setComplete(false)
    } catch (error) {
      setResultMessage(error instanceof Error ? error.message : String(error))
      setDetailLines([])
      setComplete(false)
    } finally {
      setRunning(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div style={{ minWidth: 0, flex: '1 1 420px' }}>
          <div className="flex items-center gap-2" style={{ color: colors.textPrimary }}>
            <HeadCircuit size={18} weight="fill" style={{ color: colors.accent }} />
            <div style={{ fontSize: 15, fontWeight: 800 }}>A setup assistant, not a terminal wizard</div>
          </div>
          <div style={{ fontSize: 11, lineHeight: 1.7, color: colors.textSecondary, marginTop: 6, maxWidth: 680 }}>
            Orbit keeps the original floating UI underneath and walks through setup in plain English here. No terminal steps. No OpenClaw jargon unless you open Advanced.
          </div>
        </div>
        <SecondaryButton
          label={draft.showAdvanced ? 'Hide advanced' : 'Show advanced'}
          onClick={() => setDraft((current) => current ? { ...current, showAdvanced: !current.showAdvanced } : current)}
          colors={colors}
        />
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {STEP_TITLES.map((title, index) => (
          <StepPill
            key={title}
            title={title}
            active={step === index}
            complete={complete || step > index}
            colors={colors}
          />
        ))}
      </div>

      <div
        style={{
          borderRadius: 20,
          padding: 16,
          background: colors.surfaceHover,
          border: `1px solid ${colors.containerBorder}`,
        }}
      >
        <div className="flex items-center gap-2" style={{ color: colors.textPrimary }}>
          <RocketLaunch size={16} weight="fill" style={{ color: colors.accent }} />
          <div style={{ fontSize: 13, fontWeight: 800 }}>
            {environment.cliInstalled
              ? 'Orbit found OpenClaw on this Mac.'
              : `Orbit will install OpenClaw for you with ${draft.installMethod === 'npm' ? 'npm' : 'Homebrew'}.`}
          </div>
        </div>
        <div style={{ fontSize: 11, lineHeight: 1.7, color: colors.textSecondary, marginTop: 8 }}>
          Machine: {environment.machineName || 'This Mac'}.
          {' '}
          {isRemote
            ? 'You are connecting Orbit to an OpenClaw setup that already exists elsewhere.'
            : 'This setup path is for this Mac and keeps the original Orbit floating interface in place.'}
        </div>
      </div>

      {step === 0 && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 800, color: colors.textPrimary }}>What should Orbit call your helper?</div>
            <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 6 }}>
              This is just the friendly name you will see in Orbit. It does not change OpenClaw’s internal system names.
            </div>
            <div style={{ marginTop: 12 }}>
              <TextField
                value={draft.assistantName}
                onChange={(value) => setDraft((current) => current ? { ...current, assistantName: value } : current)}
                placeholder="Nova"
                colors={colors}
              />
            </div>
          </div>

          <div>
            <div style={{ fontSize: 13, fontWeight: 800, color: colors.textPrimary }}>What do you mainly want help with?</div>
            <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 6 }}>
              Orbit uses this to choose sensible defaults, helper packs, and starter routines.
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 12,
                marginTop: 12,
              }}
            >
              {PERSONAS.map((persona) => (
                <ChoiceCard
                  key={persona.id}
                  title={persona.title}
                  summary={persona.summary}
                  detail={persona.installFocus}
                  selected={draft.persona === persona.id}
                  onClick={() => setDraft((current) => current ? { ...current, persona: persona.id } : current)}
                  colors={colors}
                  icon={persona.icon}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {step === 1 && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 800, color: colors.textPrimary }}>Where is OpenClaw going to live?</div>
            <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 6 }}>
              Most people should choose This Mac. Remote is only for people who already run OpenClaw somewhere else.
            </div>
            <div className="flex items-center gap-2 flex-wrap" style={{ marginTop: 12 }}>
              <ChoiceCard
                title="This Mac"
                summary="Orbit installs or finishes OpenClaw right here and keeps the floating UI local."
                selected={draft.mode === 'local'}
                onClick={() => setDraft((current) => current ? { ...current, mode: 'local' } : current)}
                colors={colors}
                icon={<Wrench size={16} weight="fill" />}
              />
              <ChoiceCard
                title="Somewhere else"
                summary="Orbit connects to an OpenClaw setup you already have on another machine or server."
                selected={draft.mode === 'remote'}
                onClick={() => setDraft((current) => current ? { ...current, mode: 'remote' } : current)}
                colors={colors}
                icon={<GlobeHemisphereWest size={16} weight="fill" />}
              />
            </div>
          </div>

          {isRemote ? (
            <div
              style={{
                borderRadius: 20,
                padding: 16,
                background: colors.surfaceHover,
                border: `1px solid ${colors.containerBorder}`,
                display: 'grid',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: colors.textPrimary }}>OpenClaw address</div>
                <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 4 }}>
                  Paste the address you were given, like `wss://your-openclaw-server`.
                </div>
                <div style={{ marginTop: 8 }}>
                  <TextField
                    value={draft.remoteUrl}
                    onChange={(value) => setDraft((current) => current ? { ...current, remoteUrl: value } : current)}
                    placeholder="wss://openclaw.example.com"
                    colors={colors}
                  />
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: colors.textPrimary }}>Access code</div>
                <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 4 }}>
                  If your remote setup gave you a token, paste it here.
                </div>
                <div style={{ marginTop: 8 }}>
                  <TextField
                    value={draft.remoteToken}
                    onChange={(value) => setDraft((current) => current ? { ...current, remoteToken: value } : current)}
                    placeholder="Paste token if you were given one"
                    colors={colors}
                    type="password"
                  />
                </div>
              </div>
            </div>
          ) : (
            <>
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, color: colors.textPrimary }}>Which AI account should power {draft.assistantName.trim() || 'Orbit'}?</div>
                <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 6 }}>
                  Pick one. Orbit keeps you here in the app while you paste the key.
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: 12,
                    marginTop: 12,
                  }}
                >
                  {PROVIDERS.map((entry) => (
                    <ChoiceCard
                      key={entry.id}
                      title={entry.title}
                      summary={entry.summary}
                      selected={draft.authChoice === entry.id}
                      onClick={() => setDraft((current) => current ? { ...current, authChoice: entry.id, secret: entry.id === 'skip' ? '' : current.secret } : current)}
                      colors={colors}
                      icon={<HeadCircuit size={16} weight="fill" />}
                    />
                  ))}
                </div>
              </div>

              {draft.authChoice !== 'skip' && (
                <div
                  style={{
                    borderRadius: 20,
                    padding: 16,
                    background: colors.surfaceHover,
                    border: `1px solid ${colors.containerBorder}`,
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: colors.textPrimary }}>
                    {provider.title} key
                  </div>
                  <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 4 }}>
                    Paste your key here. Orbit uses it to finish setup without sending you to Terminal.
                  </div>
                  <div style={{ marginTop: 10 }}>
                    <TextField
                      value={draft.secret}
                      onChange={(value) => setDraft((current) => current ? { ...current, secret: value } : current)}
                      placeholder={provider.placeholder}
                      colors={colors}
                      type="password"
                    />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap" style={{ marginTop: 12 }}>
                    {provider.dashboardUrl && (
                      <SecondaryButton
                        label={`Open ${provider.title}`}
                        onClick={() => void window.openclawUI.openExternal(provider.dashboardUrl!)}
                        colors={colors}
                        icon={<ArrowSquareOut size={12} />}
                      />
                    )}
                    {provider.docsUrl && (
                      <SecondaryButton
                        label="Open guide"
                        onClick={() => void window.openclawUI.openExternal(provider.docsUrl!)}
                        colors={colors}
                        icon={<ArrowSquareOut size={12} />}
                      />
                    )}
                  </div>
                </div>
              )}

              {draft.showAdvanced && (
                <div
                  style={{
                    borderRadius: 20,
                    padding: 16,
                    background: colors.surfaceHover,
                    border: `1px solid ${colors.containerBorder}`,
                    display: 'grid',
                    gap: 12,
                  }}
                >
                  {!environment.cliInstalled && (
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: colors.textPrimary }}>Install OpenClaw with</div>
                      <div className="flex items-center gap-2 flex-wrap" style={{ marginTop: 8 }}>
                        <SecondaryButton
                          label="Homebrew"
                          onClick={() => setDraft((current) => current ? { ...current, installMethod: 'brew' } : current)}
                          colors={colors}
                          disabled={!environment.brewInstalled}
                        />
                        <SecondaryButton
                          label="npm"
                          onClick={() => setDraft((current) => current ? { ...current, installMethod: 'npm' } : current)}
                          colors={colors}
                          disabled={!environment.npmInstalled}
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: colors.textPrimary }}>OpenClaw files folder</div>
                    <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 4 }}>
                      You normally do not need to change this.
                    </div>
                    <div style={{ marginTop: 8 }}>
                      <TextField
                        value={draft.workspacePath}
                        onChange={(value) => setDraft((current) => current ? { ...current, workspacePath: value } : current)}
                        placeholder="~/.openclaw/workspace"
                        colors={colors}
                      />
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {step === 2 && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div>
            <div className="flex items-center gap-2" style={{ color: colors.textPrimary }}>
              <ShieldCheck size={16} weight="fill" style={{ color: colors.accent }} />
              <div style={{ fontSize: 13, fontWeight: 800 }}>How much freedom should your helper have?</div>
            </div>
            <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 6 }}>
              You can change this later from the shield control in Orbit.
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 12,
                marginTop: 12,
              }}
            >
              {AUTONOMY_OPTIONS.map((entry) => (
                <ChoiceCard
                  key={entry.id}
                  title={entry.title}
                  summary={entry.summary}
                  selected={draft.autonomyLevel === entry.id}
                  onClick={() => setDraft((current) => current ? {
                    ...current,
                    autonomyLevel: entry.id,
                    permissionMode: entry.permissionMode,
                  } : current)}
                  colors={colors}
                  icon={<ShieldCheck size={16} weight="fill" />}
                />
              ))}
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 12,
            }}
          >
            <ToggleCard
              title="Keep it ready in the background"
              summary="Orbit starts OpenClaw in the background so it is ready when you open the floating UI."
              checked={draft.installDaemon}
              onClick={() => setDraft((current) => current ? { ...current, installDaemon: !current.installDaemon } : current)}
              colors={colors}
            />
            <ToggleCard
              title="Add recommended helpers"
              summary="Orbit installs a small starter pack based on the kind of work you picked."
              checked={draft.installRecommendedSkills}
              onClick={() => setDraft((current) => current ? { ...current, installRecommendedSkills: !current.installRecommendedSkills } : current)}
              colors={colors}
            />
            <ToggleCard
              title="Add helpful routines"
              summary="Orbit creates a few simple background routines like daily recaps or planning check-ins."
              checked={draft.createStarterAutomations}
              onClick={() => setDraft((current) => current ? { ...current, createStarterAutomations: !current.createStarterAutomations } : current)}
              colors={colors}
            />
          </div>
        </div>
      )}

      {step === 3 && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 800, color: colors.textPrimary }}>Which browser do you normally use?</div>
            <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 6 }}>
              Orbit uses this to keep examples and shortcuts familiar. It does not change your browser settings.
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 12,
                marginTop: 12,
              }}
            >
              {BROWSERS.map((browser) => (
                <ChoiceCard
                  key={browser.id}
                  title={browser.title}
                  summary={browser.summary}
                  selected={draft.preferredBrowser === browser.id}
                  onClick={() => setDraft((current) => current ? { ...current, preferredBrowser: browser.id } : current)}
                  colors={colors}
                />
              ))}
            </div>
          </div>

          <div
            style={{
              borderRadius: 20,
              padding: 16,
              background: colors.surfaceHover,
              border: `1px solid ${colors.containerBorder}`,
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 800, color: colors.textPrimary }}>What do you already use?</div>
            <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 6 }}>
              Tell Orbit what is already part of your life. This helps it suggest the right helpers and examples.
              {' '}
              Orbit does not sign in to any of these here.
            </div>
            <div className="flex items-center gap-2 flex-wrap" style={{ marginTop: 12 }}>
              {APP_OPTIONS.map((app) => (
                <AppChip
                  key={app.id}
                  label={app.title}
                  selected={draft.selectedApps.includes(app.id)}
                  onClick={() => toggleApp(app.id)}
                  colors={colors}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {step === 4 && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div
            style={{
              borderRadius: 20,
              padding: 16,
              background: colors.surfaceHover,
              border: `1px solid ${colors.containerBorder}`,
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 800, color: colors.textPrimary }}>Orbit will do this for you</div>
            <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
              <div style={{ fontSize: 11, color: colors.textSecondary }}>Helper name: {draft.assistantName.trim() || 'Orbit'}</div>
              <div style={{ fontSize: 11, color: colors.textSecondary }}>Main job: {humanPersonaTitle(draft.persona)}</div>
              <div style={{ fontSize: 11, color: colors.textSecondary }}>
                AI source: {isRemote ? 'Existing OpenClaw machine' : humanProviderTitle(draft.authChoice)}
              </div>
              <div style={{ fontSize: 11, color: colors.textSecondary }}>
                Freedom level: {humanAutonomyTitle(draft.autonomyLevel)}
              </div>
              <div style={{ fontSize: 11, color: colors.textSecondary }}>
                Browser: {humanBrowserTitle(draft.preferredBrowser)}
              </div>
              <div style={{ fontSize: 11, color: colors.textSecondary }}>
                Apps you use: {summarizeApps(draft.selectedApps)}
              </div>
              {!isRemote && (
                <div style={{ fontSize: 11, color: colors.textSecondary }}>
                  Keep ready in background: {draft.installDaemon ? 'Yes' : 'No'}
                </div>
              )}
              {!isRemote && (
                <div style={{ fontSize: 11, color: colors.textSecondary }}>
                  Add recommended helpers: {draft.installRecommendedSkills ? 'Yes' : 'No'}
                </div>
              )}
              {!isRemote && (
                <div style={{ fontSize: 11, color: colors.textSecondary }}>
                  Add helpful routines: {draft.createStarterAutomations ? 'Yes' : 'No'}
                </div>
              )}
            </div>
          </div>

          <div
            style={{
              borderRadius: 20,
              padding: 16,
              background: colors.surfaceHover,
              border: `1px solid ${colors.containerBorder}`,
            }}
          >
            <div className="flex items-center gap-2" style={{ color: colors.textPrimary }}>
              <ShieldCheck size={16} weight="fill" style={{ color: colors.accent }} />
              <div style={{ fontSize: 13, fontWeight: 800 }}>Simple, transparent defaults</div>
            </div>
            <div style={{ fontSize: 11, lineHeight: 1.7, color: colors.textSecondary, marginTop: 8 }}>
              Orbit keeps the setup local by default, uses a loopback-only connection on this Mac, and keeps the original floating UI as the main interface. The setup choices above are here so a beginner can make the big decisions without reading OpenClaw docs first.
            </div>
          </div>

          {running && (
            <div
              style={{
                borderRadius: 20,
                padding: 16,
                background: colors.surfaceHover,
                border: `1px solid ${colors.containerBorder}`,
              }}
            >
              <div className="flex items-center gap-3" style={{ color: colors.textPrimary }}>
                <SpinnerGap size={16} className="animate-spin" style={{ color: colors.accent }} />
                <div style={{ fontSize: 14, fontWeight: 800 }}>Setting everything up</div>
              </div>
              <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 8 }}>
                Orbit is doing the technical work in the background.
              </div>
              <div style={{ marginTop: 12 }}>
                <EventLog events={events} colors={colors} />
              </div>
            </div>
          )}

          {!running && resultMessage && (
            <div
              style={{
                borderRadius: 16,
                padding: '12px 14px',
                background: complete ? colors.statusCompleteBg : colors.statusErrorBg,
                color: complete ? colors.statusComplete : colors.statusError,
                fontSize: 11,
                lineHeight: 1.7,
              }}
            >
              {resultMessage}
            </div>
          )}

          {!running && detailLines.length > 0 && (
            <div
              style={{
                borderRadius: 18,
                padding: 14,
                background: colors.codeBg,
                border: `1px solid ${colors.containerBorder}`,
              }}
            >
              {detailLines.map((line, index) => (
                <div key={`${line}-${index}`} style={{ fontSize: 11, lineHeight: 1.65, color: colors.textSecondary }}>
                  {line}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {errorMessage && (
        <div
          style={{
            borderRadius: 14,
            padding: '11px 13px',
            background: colors.statusErrorBg,
            color: colors.statusError,
            fontSize: 11,
            lineHeight: 1.6,
          }}
        >
          {errorMessage}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <SecondaryButton
          label={step === 0 ? 'Enter Orbit' : 'Back'}
          onClick={() => {
            if (step === 0) {
              dismissWelcome()
              return
            }
            goBack()
          }}
          colors={colors}
          disabled={running}
        />

        <div className="flex items-center gap-2 flex-wrap">
          {complete ? (
            <>
              <SecondaryButton
                label="Stay here"
                onClick={() => {
                  setComplete(false)
                  setResultMessage(null)
                  setDetailLines([])
                }}
                colors={colors}
              />
              <PrimaryButton
                label="Start using Orbit"
                onClick={() => dismissWelcome()}
                colors={colors}
              />
            </>
          ) : step < STEP_TITLES.length - 1 ? (
            <PrimaryButton
              label="Continue"
              onClick={goNext}
              colors={colors}
            />
          ) : (
            <>
              <SecondaryButton
                label="Enter Orbit for now"
                onClick={() => dismissWelcome()}
                colors={colors}
                disabled={running}
              />
              <PrimaryButton
                label="Set up OpenClaw"
                onClick={() => void startSetup()}
                colors={colors}
                busy={running}
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
