import React, { useEffect, useMemo, useState } from 'react'
import { CheckCircle, HeadCircuit, LockKey, RocketLaunch, SpinnerGap, Wrench } from '@phosphor-icons/react'
import type {
  GuidedSetupAuthChoice,
  GuidedSetupEvent,
  GuidedSetupInput,
  GuidedSetupPersona,
  GuidedSetupResult,
  OpenClawEnvironmentSnapshot,
} from '../../shared/types'
import { useSessionStore } from '../stores/sessionStore'
import { useColors } from '../theme'

type PersonaCard = {
  id: GuidedSetupPersona
  title: string
  summary: string
  bestFor: string
  skillsLabel: string
  automationsLabel: string
}

type ProviderOption = {
  value: GuidedSetupAuthChoice
  label: string
  hint: string
  defaultModel?: string
}

type ProviderGuide = {
  dashboardUrl?: string
  docsUrl: string
  steps: string[]
  note: string
}

const PERSONAS: PersonaCard[] = [
  {
    id: 'coder',
    title: 'Build software',
    summary: 'Best for code, bugs, documentation, browser work, and shipping faster with less manual effort.',
    bestFor: 'Developers, makers, indie hackers',
    skillsLabel: 'Code, repo, docs, and browser helpers',
    automationsLabel: 'Daily coding plan and cleanup reminders',
  },
  {
    id: 'student',
    title: 'Study and learn',
    summary: 'Best for classes, notes, PDFs, research, revision, and turning material into something easier to understand.',
    bestFor: 'Students, self-learners, exam prep',
    skillsLabel: 'Notes, PDF, and research helpers',
    automationsLabel: 'Study plans and recap reminders',
  },
  {
    id: 'founder',
    title: 'Run a business',
    summary: 'Best for product thinking, planning, writing, web research, and staying focused on what matters most.',
    bestFor: 'Founders, operators, managers',
    skillsLabel: 'Writing, docs, and browser helpers',
    automationsLabel: 'Daily briefs and momentum reviews',
  },
  {
    id: 'researcher',
    title: 'Research deeply',
    summary: 'Best for careful research, source checking, long reads, and building answers you can trust.',
    bestFor: 'Researchers, analysts, writers',
    skillsLabel: 'Source review, PDF, and browser helpers',
    automationsLabel: 'Research digests and source reviews',
  },
  {
    id: 'operator',
    title: 'Keep things running',
    summary: 'Best for maintenance, runbooks, health checks, checklists, and operational work that needs to stay organized.',
    bestFor: 'Operators, admins, support teams',
    skillsLabel: 'Terminal, docs, and operations helpers',
    automationsLabel: 'Ops snapshots and incident prep',
  },
  {
    id: 'general',
    title: 'Everyday help',
    summary: 'A simple starting point for writing, browsing, planning, notes, and everyday personal productivity.',
    bestFor: 'Anyone who wants a general-purpose assistant',
    skillsLabel: 'General browser, writing, and notes helpers',
    automationsLabel: 'Daily priorities',
  },
]

const PROVIDERS: ProviderOption[] = [
  { value: 'apiKey', label: 'Anthropic / Claude', hint: 'Choose this if your API key comes from Anthropic.', defaultModel: 'anthropic/claude-opus-4-6' },
  { value: 'openai-api-key', label: 'OpenAI', hint: 'Choose this if you want Orbit to use OpenAI models.', defaultModel: 'openai/gpt-5.4' },
  { value: 'openrouter-api-key', label: 'OpenRouter', hint: 'Choose this if you already use OpenRouter for model access.', defaultModel: 'openrouter/auto' },
  { value: 'gemini-api-key', label: 'Google Gemini', hint: 'Choose this if you have a Gemini API key from Google.', defaultModel: 'google/gemini-3-pro-preview' },
  { value: 'ai-gateway-api-key', label: 'Vercel AI Gateway', hint: 'Choose this if your team routes model access through Vercel.', defaultModel: 'vercel-ai-gateway/anthropic/claude-opus-4.6' },
  { value: 'moonshot-api-key', label: 'Moonshot', hint: 'Choose this if you have a Moonshot API key.', defaultModel: 'moonshot/kimi-k2-0905-preview' },
]

const PROVIDER_GUIDES: Partial<Record<GuidedSetupAuthChoice, ProviderGuide>> = {
  'openai-api-key': {
    dashboardUrl: 'https://platform.openai.com/api-keys',
    docsUrl: 'https://platform.openai.com/docs/overview',
    steps: [
      'Open the OpenAI API keys page.',
      'Sign in or create your OpenAI Platform account.',
      'Create a new secret key and copy it.',
      'Paste that key back into Orbit.',
    ],
    note: 'Best if you want direct OpenAI API access and usage-based billing.',
  },
  apiKey: {
    dashboardUrl: 'https://console.anthropic.com/',
    docsUrl: 'https://docs.anthropic.com/en/docs/get-started',
    steps: [
      'Open Anthropic Console.',
      'Sign in or create your Anthropic account.',
      'Open API keys in the console and create a key.',
      'Paste that key back into Orbit.',
    ],
    note: 'Best if you want to use Claude models directly through Anthropic.',
  },
  'openrouter-api-key': {
    dashboardUrl: 'https://openrouter.ai/keys',
    docsUrl: 'https://openrouter.ai/docs/quickstart',
    steps: [
      'Open the OpenRouter keys page.',
      'Sign in or create your OpenRouter account.',
      'Create a new API key and copy it.',
      'Paste that key back into Orbit.',
    ],
    note: 'Best if you want one key that can reach many different model providers.',
  },
  'gemini-api-key': {
    dashboardUrl: 'https://aistudio.google.com/app/apikey',
    docsUrl: 'https://ai.google.dev/gemini-api/docs',
    steps: [
      'Open Google AI Studio.',
      'Sign in with your Google account.',
      'Create an API key and copy it.',
      'Paste that key back into Orbit.',
    ],
    note: 'Best if you plan to use Google Gemini models.',
  },
  'ai-gateway-api-key': {
    dashboardUrl: 'https://vercel.com/dashboard',
    docsUrl: 'https://vercel.com/docs/ai-gateway',
    steps: [
      'Open your Vercel dashboard.',
      'Open AI Gateway in Vercel.',
      'Create or copy your AI Gateway key.',
      'Come back to Orbit and paste that key.',
    ],
    note: 'Best for teams already routing model usage through Vercel.',
  },
  'moonshot-api-key': {
    dashboardUrl: 'https://platform.moonshot.ai/',
    docsUrl: 'https://platform.moonshot.ai/',
    steps: [
      'Open the Moonshot platform.',
      'Sign in or create your account.',
      'Create or copy your Moonshot API key.',
      'Come back to Orbit and paste that key.',
    ],
    note: 'Best if you already have a Moonshot account.',
  },
}

const PHASE_LABELS: Record<GuidedSetupEvent['phase'], string> = {
  'install-cli': 'App tools',
  configure: 'Your account',
  connect: 'Background service',
  finalize: 'Finishing up',
}

function FieldLabel({ title, detail, colors }: { title: string; detail?: string; colors: ReturnType<typeof useColors> }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: colors.textPrimary }}>{title}</div>
      {detail && (
        <div style={{ fontSize: 11, lineHeight: 1.55, color: colors.textSecondary, marginTop: 3 }}>
          {detail}
        </div>
      )}
    </div>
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
  type?: 'text' | 'password' | 'number'
}) {
  return (
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      type={type}
      style={{
        width: '100%',
        borderRadius: 14,
        border: `1px solid ${colors.inputBorder}`,
        background: colors.inputPillBg,
        color: colors.textPrimary,
        padding: '11px 13px',
        fontSize: 12,
        outline: 'none',
      }}
    />
  )
}

function ToggleRow({
  label,
  detail,
  checked,
  onChange,
  colors,
}: {
  label: string
  detail: string
  checked: boolean
  onChange: (checked: boolean) => void
  colors: ReturnType<typeof useColors>
}) {
  return (
    <button
      onClick={() => onChange(!checked)}
      style={{
        width: '100%',
        textAlign: 'left',
        borderRadius: 16,
        padding: 14,
        border: `1px solid ${checked ? colors.accentBorderMedium : colors.containerBorder}`,
        background: checked ? colors.accentLight : colors.surfaceHover,
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: colors.textPrimary }}>{label}</div>
          <div style={{ fontSize: 11, lineHeight: 1.55, color: colors.textSecondary, marginTop: 4 }}>{detail}</div>
        </div>
        <div
          style={{
            width: 18,
            height: 18,
            borderRadius: 999,
            background: checked ? colors.accent : 'transparent',
            border: `1px solid ${checked ? colors.accent : colors.containerBorder}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: colors.textOnAccent,
            flexShrink: 0,
          }}
        >
          {checked ? <CheckCircle size={12} weight="fill" /> : null}
        </div>
      </div>
    </button>
  )
}

function SegmentedChoice<T extends string>({
  value,
  onChange,
  options,
  colors,
}: {
  value: T
  onChange: (value: T) => void
  options: Array<{ value: T; label: string }>
  colors: ReturnType<typeof useColors>
}) {
  return (
    <div
      className="flex items-center gap-2"
      style={{
        padding: 6,
        borderRadius: 999,
        background: colors.surfaceHover,
        border: `1px solid ${colors.containerBorder}`,
      }}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            onClick={() => onChange(option.value)}
            style={{
              flex: 1,
              borderRadius: 999,
              padding: '9px 12px',
              background: active ? colors.surfacePrimary : 'transparent',
              border: `1px solid ${active ? colors.tabActiveBorder : 'transparent'}`,
              color: active ? colors.textPrimary : colors.textSecondary,
              fontSize: 12,
              fontWeight: active ? 700 : 500,
            }}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

function SetupActionButton({
  label,
  onClick,
  colors,
  disabled = false,
  busy = false,
}: {
  label: string
  onClick: () => void
  colors: ReturnType<typeof useColors>
  disabled?: boolean
  busy?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled || busy}
      className="inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-[12px] font-semibold"
      style={{
        background: disabled ? colors.btnDisabled : colors.accent,
        color: colors.textOnAccent,
        opacity: busy ? 0.85 : 1,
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
}: {
  label: string
  onClick: () => void
  colors: ReturnType<typeof useColors>
  disabled?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center justify-center rounded-full px-4 py-2 text-[12px] font-medium"
      style={{
        background: colors.surfacePrimary,
        color: colors.textPrimary,
        border: `1px solid ${colors.containerBorder}`,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {label}
    </button>
  )
}

function StepPill({
  index,
  title,
  active,
  complete,
  colors,
}: {
  index: number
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
        background: active ? colors.surfacePrimary : colors.surfaceHover,
        border: `1px solid ${active ? colors.tabActiveBorder : colors.containerBorder}`,
      }}
    >
      <div className="flex items-center gap-3">
        <div
          style={{
            width: 24,
            height: 24,
            borderRadius: 999,
            background: complete ? colors.statusCompleteBg : colors.accentLight,
            color: complete ? colors.statusComplete : colors.accent,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 11,
            fontWeight: 800,
          }}
        >
          {complete ? <CheckCircle size={12} weight="fill" /> : index}
        </div>
        <div style={{ fontSize: 11, fontWeight: 700, color: colors.textPrimary }}>{title}</div>
      </div>
    </div>
  )
}

function ResultLog({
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
        <div style={{ fontSize: 11, color: colors.textSecondary }}>Orbit is preparing the setup run.</div>
      ) : (
        events.map((event, index) => (
          <div key={`${event.runId}-${index}`} style={{ fontSize: 11, lineHeight: 1.65, color: colors.textSecondary }}>
            <span style={{ color: colors.textTertiary, marginRight: 6 }}>{PHASE_LABELS[event.phase]}</span>
            <span style={{ color: event.level === 'error' ? colors.statusError : event.level === 'success' ? colors.statusComplete : colors.textSecondary }}>
              {event.message}
            </span>
          </div>
        ))
      )}
    </div>
  )
}

function buildInitialInput(environment: OpenClawEnvironmentSnapshot): GuidedSetupInput {
  return {
    persona: 'general',
    installMethod: environment.brewInstalled ? 'brew' : 'npm',
    workspacePath: environment.workspacePath || `${environment.configPath.replace(/openclaw\.json$/, '')}workspace`,
    mode: 'local',
    nodeManager: 'npm',
    installDaemon: true,
    installRecommendedSkills: true,
    createStarterAutomations: true,
    skipChannels: true,
    skipHealthChecks: false,
    local: {
      authChoice: 'openai-api-key',
      secret: '',
      gatewayAuth: 'token',
      gatewayPort: 18789,
      gatewayBind: 'loopback',
    },
    remote: {
      url: '',
      token: '',
    },
  }
}

function providerKeyLabel(provider: ProviderOption): string {
  return `${provider.label} API key`
}

function ProviderHelpCard({
  provider,
  colors,
}: {
  provider: ProviderOption
  colors: ReturnType<typeof useColors>
}) {
  const guide = PROVIDER_GUIDES[provider.value]
  if (!guide) return null

  return (
    <div
      style={{
        borderRadius: 18,
        padding: 14,
        background: colors.surfaceHover,
        border: `1px solid ${colors.containerBorder}`,
      }}
    >
      <div style={{ fontSize: 12, fontWeight: 800, color: colors.textPrimary }}>
        Need a {provider.label} key?
      </div>
      <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 6 }}>
        {guide.note}
      </div>
      <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
        {guide.steps.map((step, index) => (
          <div key={`${provider.value}-${index}`} style={{ fontSize: 11, lineHeight: 1.55, color: colors.textSecondary }}>
            <span style={{ color: colors.textPrimary, fontWeight: 700, marginRight: 6 }}>{index + 1}.</span>
            {step}
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 flex-wrap" style={{ marginTop: 12 }}>
        {guide.dashboardUrl && (
          <SecondaryButton
            label={`Open ${provider.label}`}
            onClick={() => void window.openclawUI.openExternal(guide.dashboardUrl!)}
            colors={colors}
          />
        )}
        <SecondaryButton
          label="Open setup guide"
          onClick={() => void window.openclawUI.openExternal(guide.docsUrl)}
          colors={colors}
        />
      </div>
    </div>
  )
}

function installMethodLabel(method?: GuidedSetupInput['installMethod']): string {
  return method === 'npm' ? 'npm' : 'Homebrew'
}

export function SetupWizard() {
  const staticInfo = useSessionStore((s) => s.staticInfo)
  const initStaticInfo = useSessionStore((s) => s.initStaticInfo)
  const loadConnectionSettings = useSessionStore((s) => s.loadConnectionSettings)
  const loadMarketplace = useSessionStore((s) => s.loadMarketplace)
  const dismissWelcome = useSessionStore((s) => s.dismissWelcome)
  const addSystemMessage = useSessionStore((s) => s.addSystemMessage)
  const setPreferredModel = useSessionStore((s) => s.setPreferredModel)
  const colors = useColors()
  const environment = staticInfo?.environment
  const [step, setStep] = useState(0)
  const [form, setForm] = useState<GuidedSetupInput | null>(environment ? buildInitialInput(environment) : null)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [running, setRunning] = useState(false)
  const [events, setEvents] = useState<GuidedSetupEvent[]>([])
  const [result, setResult] = useState<GuidedSetupResult | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)

  useEffect(() => {
    if (!environment || form) return
    setForm(buildInitialInput(environment))
  }, [environment, form])

  useEffect(() => {
    return window.openclawUI.onGuidedSetupEvent((event) => {
      setEvents((current) => [...current, event])
    })
  }, [])

  const selectedPersona = useMemo(
    () => PERSONAS.find((persona) => persona.id === form?.persona) || PERSONAS[PERSONAS.length - 1],
    [form?.persona],
  )

  if (!environment || !form) return null

  const isRemote = form.mode === 'remote'
  const provider = PROVIDERS.find((option) => option.value === form.local?.authChoice) || PROVIDERS[1]

  const validateCurrentState = (): string | null => {
    if (!environment.cliInstalled && !form.installMethod) {
      return 'Orbit needs Homebrew or npm so it can install OpenClaw for you.'
    }

    if (step === 1 && !isRemote) {
      if (!form.local?.secret?.trim()) {
        return `Paste your ${providerKeyLabel(provider)} so Orbit can finish setup for you.`
      }
    }

    if (step === 1 && isRemote) {
      if (!form.remote?.url?.trim()) {
        return 'Enter the address for the OpenClaw setup you already have.'
      }
    }

    if (step === 2) {
      if (!form.workspacePath.trim()) {
        return 'Choose where Orbit should keep your OpenClaw files.'
      }
      if (!isRemote && form.local?.gatewayAuth === 'password' && !form.local?.gatewayPassword?.trim()) {
        return 'Enter a password for the local connection, or switch back to the recommended token option.'
      }
    }

    if (step === 3) {
      if (isRemote && !form.remote?.url?.trim()) {
        return 'Enter the address for the OpenClaw setup you want Orbit to use.'
      }
      if (!isRemote && !form.local?.secret?.trim()) {
        return `Paste your ${providerKeyLabel(provider)} before starting setup.`
      }
    }

    return null
  }

  const nextStep = () => {
    const error = validateCurrentState()
    setValidationError(error)
    if (error) return
    setStep((current) => Math.min(3, current + 1))
  }

  const previousStep = () => {
    setValidationError(null)
    setStep((current) => Math.max(0, current - 1))
  }

  const startSetup = async () => {
    const error = validateCurrentState()
    setValidationError(error)
    if (error) return

    setRunning(true)
    setResult(null)
    setEvents([])

    try {
      const nextResult = await window.openclawUI.startGuidedSetup(form)
      setResult(nextResult)
      await initStaticInfo()
      await loadConnectionSettings()
      await loadMarketplace(true).catch(() => {})

      if (nextResult.ok) {
        if (nextResult.selectedDefaultModel) {
          await setPreferredModel(nextResult.selectedDefaultModel)
        }
        const summary = nextResult.summary?.length ? nextResult.summary.join('\n') : nextResult.message
        addSystemMessage(`Orbit setup complete.\n${summary}`)
      }
    } catch (error) {
      setResult({
        ok: false,
        runId: '',
        message: error instanceof Error ? error.message : String(error),
        logs: [],
        summary: [],
        environment,
        connectionSettings: await window.openclawUI.getConnectionSettings(),
      })
    } finally {
      setRunning(false)
    }
  }

  const stepTitles = ['How you’ll use it', 'Your AI account', 'Options', 'Let Orbit finish']

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="flex items-center gap-3" style={{ color: colors.textPrimary }}>
            <HeadCircuit size={18} weight="fill" style={{ color: colors.accent }} />
            <div>
              <div style={{ fontSize: 15, fontWeight: 800 }}>Simple setup</div>
              <div style={{ fontSize: 11, color: colors.textSecondary, marginTop: 2 }}>
                Choose how you want to use it, paste one key, and Orbit handles the technical setup.
              </div>
            </div>
          </div>

      <div className="flex items-center gap-2">
        {stepTitles.map((title, index) => (
          <StepPill
            key={title}
            index={index + 1}
            title={title}
            active={step === index}
            complete={step > index || (result?.ok === true && index === stepTitles.length - 1)}
            colors={colors}
          />
        ))}
      </div>

      <div
        style={{
          borderRadius: 18,
          padding: 14,
          background: colors.surfaceHover,
          border: `1px solid ${colors.containerBorder}`,
          display: 'grid',
          gap: 8,
        }}
      >
        <div style={{ fontSize: 12, fontWeight: 800, color: colors.textPrimary }}>
          What you need to do
        </div>
        <div style={{ fontSize: 11, lineHeight: 1.7, color: colors.textSecondary }}>
          1. Pick the kind of help you want.
        </div>
        <div style={{ fontSize: 11, lineHeight: 1.7, color: colors.textSecondary }}>
          2. Paste one API key, or connect to an OpenClaw setup you already have.
        </div>
        <div style={{ fontSize: 11, lineHeight: 1.7, color: colors.textSecondary }}>
          3. Orbit installs OpenClaw, turns on the background connection, and adds the right helpers for you.
        </div>
      </div>

      {result?.ok ? (
        <div
          style={{
            borderRadius: 22,
            padding: 18,
            background: colors.surfaceHover,
            border: `1px solid ${colors.containerBorder}`,
          }}
        >
          <div className="flex items-center gap-3" style={{ color: colors.textPrimary }}>
            <RocketLaunch size={18} weight="fill" style={{ color: colors.statusComplete }} />
            <div style={{ fontSize: 16, fontWeight: 800 }}>OpenClaw is ready.</div>
          </div>

          <div style={{ fontSize: 12, lineHeight: 1.65, color: colors.textSecondary, marginTop: 12 }}>
            {result.message}
          </div>

          {(result.summary || []).length > 0 && (
            <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
              {(result.summary || []).map((line, index) => (
                <div
                  key={`${line}-${index}`}
                  style={{
                    borderRadius: 14,
                    padding: '10px 12px',
                    background: colors.surfacePrimary,
                    border: `1px solid ${colors.containerBorder}`,
                    fontSize: 11,
                    color: colors.textPrimary,
                  }}
                >
                  {line}
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 flex-wrap" style={{ marginTop: 16 }}>
            <SetupActionButton
              label="Start using Orbit"
              onClick={() => dismissWelcome()}
              colors={colors}
            />
            <SecondaryButton
              label="Stay in setup"
              onClick={() => setResult(null)}
              colors={colors}
            />
          </div>
        </div>
      ) : running ? (
        <div
          style={{
            borderRadius: 22,
            padding: 18,
            background: colors.surfaceHover,
            border: `1px solid ${colors.containerBorder}`,
          }}
        >
          <div className="flex items-center gap-3" style={{ color: colors.textPrimary }}>
            <SpinnerGap size={18} className="animate-spin" style={{ color: colors.accent }} />
            <div style={{ fontSize: 16, fontWeight: 800 }}>Setting things up for you</div>
          </div>
          <div style={{ fontSize: 12, lineHeight: 1.65, color: colors.textSecondary, marginTop: 10 }}>
            Orbit is connecting your account, preparing this Mac, and adding the recommended helpers for the way you work.
          </div>
          <div style={{ marginTop: 16 }}>
            <ResultLog events={events} colors={colors} />
          </div>
        </div>
      ) : (
        <>
          {step === 0 && (
            <div style={{ display: 'grid', gap: 14 }}>
              <div
                style={{
                  borderRadius: 20,
                  padding: 16,
                  background: colors.surfaceHover,
                  border: `1px solid ${colors.containerBorder}`,
                }}
              >
                <div className="flex items-center gap-3" style={{ color: colors.textPrimary }}>
                  <Wrench size={16} weight="fill" style={{ color: colors.accent }} />
                  <div style={{ fontSize: 13, fontWeight: 800 }}>What Orbit will handle</div>
                </div>
                <div style={{ fontSize: 11, lineHeight: 1.65, color: colors.textSecondary, marginTop: 10 }}>
                  {environment.cliInstalled
                    ? 'OpenClaw is already installed on this Mac, so Orbit will focus on connecting your account and getting everything ready.'
                    : `Orbit will install OpenClaw for you automatically using ${installMethodLabel(form.installMethod)} before the rest of setup begins.`}
                </div>
                {!environment.cliInstalled && environment.brewInstalled && environment.npmInstalled && (
                  <div style={{ fontSize: 10, color: colors.textTertiary, marginTop: 10 }}>
                    Prefer npm instead? You can switch it in Advanced settings on the next screen.
                  </div>
                )}
              </div>

              <div style={{ fontSize: 11, color: colors.textSecondary }}>
                Pick the closest match below. Orbit will use it to choose recommended helpers, default behavior, and a few useful routines.
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 12,
                }}
              >
                {PERSONAS.map((persona) => {
                  const active = persona.id === form.persona
                  return (
                    <button
                      key={persona.id}
                      onClick={() => setForm((current) => current ? { ...current, persona: persona.id } : current)}
                      style={{
                        textAlign: 'left',
                        borderRadius: 20,
                        padding: 16,
                        background: active ? colors.surfacePrimary : colors.surfaceHover,
                        border: `1px solid ${active ? colors.tabActiveBorder : colors.containerBorder}`,
                      }}
                    >
                      <div style={{ fontSize: 14, fontWeight: 800, color: colors.textPrimary }}>{persona.title}</div>
                      <div style={{ fontSize: 11, lineHeight: 1.65, color: colors.textSecondary, marginTop: 8 }}>
                        {persona.summary}
                      </div>
                      <div style={{ fontSize: 10, color: colors.textTertiary, marginTop: 10 }}>
                    Best for: {persona.bestFor}
                  </div>
                  <div style={{ fontSize: 10, color: colors.textTertiary, marginTop: 4 }}>
                    Orbit adds: {persona.skillsLabel}
                  </div>
                  <div style={{ fontSize: 10, color: colors.textTertiary, marginTop: 4 }}>
                    Helpful routines: {persona.automationsLabel}
                  </div>
                </button>
              )
            })}
              </div>
            </div>
          )}

          {step === 1 && (
            <div style={{ display: 'grid', gap: 14 }}>
              <div>
                <FieldLabel
                  title="Where should Orbit set this up?"
                  detail="Most people should choose This Mac. Remote is only for people who already have OpenClaw running somewhere else."
                  colors={colors}
                />
                <SegmentedChoice
                  value={form.mode}
                  onChange={(value) => setForm((current) => current ? { ...current, mode: value } : current)}
                  options={[
                    { value: 'local', label: 'This Mac' },
                    { value: 'remote', label: 'Already set up elsewhere' },
                  ]}
                  colors={colors}
                />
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
                    <FieldLabel title="OpenClaw address" detail="Paste the web address for the OpenClaw setup you already have." colors={colors} />
                    <TextField
                      value={form.remote?.url || ''}
                      onChange={(value) => setForm((current) => current ? {
                        ...current,
                        remote: { ...(current.remote || { url: '', token: '' }), url: value },
                      } : current)}
                      placeholder="wss://openclaw.example.com"
                      colors={colors}
                    />
                  </div>
                  <div>
                    <FieldLabel title="Access code" detail="If your remote OpenClaw setup gave you a token, paste it here. Orbit stores it securely when macOS allows it." colors={colors} />
                    <TextField
                      value={form.remote?.token || ''}
                      onChange={(value) => setForm((current) => current ? {
                        ...current,
                        remote: { ...(current.remote || { url: '', token: '' }), token: value },
                      } : current)}
                      placeholder="Paste token if you were given one"
                      colors={colors}
                      type="password"
                    />
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: 12,
                  }}
                >
                  {PROVIDERS.map((option) => {
                    const active = option.value === form.local?.authChoice
                    return (
                      <button
                        key={option.value}
                        onClick={() => setForm((current) => current ? {
                          ...current,
                          local: {
                            ...(current.local || {
                              authChoice: option.value,
                              secret: '',
                              gatewayAuth: 'token',
                              gatewayPort: 18789,
                              gatewayBind: 'loopback',
                            }),
                            authChoice: option.value,
                          },
                        } : current)}
                        style={{
                          textAlign: 'left',
                          borderRadius: 18,
                          padding: 15,
                          background: active ? colors.surfacePrimary : colors.surfaceHover,
                          border: `1px solid ${active ? colors.tabActiveBorder : colors.containerBorder}`,
                        }}
                      >
                        <div style={{ fontSize: 12, fontWeight: 800, color: colors.textPrimary }}>{option.label}</div>
                        <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 7 }}>
                          {option.hint}
                        </div>
                        {option.defaultModel && (
                          <div style={{ fontSize: 10, color: colors.textTertiary, marginTop: 8 }}>
                    Orbit starts with: {option.defaultModel}
                  </div>
                )}
              </button>
                    )
                  })}
                </div>
              )}

              {!isRemote && (
                <>
                  <div>
                    <FieldLabel
                      title={`${provider.label} API key`}
                      detail={`Paste your ${provider.label} API key here. Orbit will use it to finish setup without sending you to Terminal.`}
                      colors={colors}
                    />
                    <TextField
                      value={form.local?.secret || ''}
                      onChange={(value) => setForm((current) => current ? {
                        ...current,
                        local: {
                          ...(current.local || {
                            authChoice: provider.value,
                            secret: '',
                            gatewayAuth: 'token',
                            gatewayPort: 18789,
                            gatewayBind: 'loopback',
                          }),
                          secret: value,
                        },
                      } : current)}
                      placeholder={`Paste your ${provider.label} API key`}
                      colors={colors}
                      type="password"
                    />
                    <div style={{ fontSize: 10, color: colors.textTertiary, marginTop: 8 }}>
                      Orbit uses this only to finish setup on this machine.
                    </div>
                  </div>

                  <ProviderHelpCard provider={provider} colors={colors} />
                </>
              )}
            </div>
          )}

          {step === 2 && (
            <div style={{ display: 'grid', gap: 14 }}>
              <div>
                <FieldLabel
                  title="Where should Orbit keep your OpenClaw files?"
                  detail="This is the main folder OpenClaw will use on this Mac."
                  colors={colors}
                />
                <TextField
                  value={form.workspacePath}
                  onChange={(value) => setForm((current) => current ? { ...current, workspacePath: value } : current)}
                  placeholder="~/.openclaw/workspace"
                  colors={colors}
                />
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                  gap: 12,
                }}
              >
                <ToggleRow
                  label="Keep OpenClaw ready in the background"
                  detail="Recommended. Orbit will start OpenClaw automatically so it is ready when you open the app."
                  checked={form.installDaemon}
                  onChange={(checked) => setForm((current) => current ? { ...current, installDaemon: checked } : current)}
                  colors={colors}
                />
                <ToggleRow
                  label="Add recommended helpers"
                  detail={`Orbit will install or enable the best helpers for ${selectedPersona.title.toLowerCase()} work after setup finishes.`}
                  checked={Boolean(form.installRecommendedSkills)}
                  onChange={(checked) => setForm((current) => current ? { ...current, installRecommendedSkills: checked } : current)}
                  colors={colors}
                />
                <ToggleRow
                  label="Add helpful routines"
                  detail="Orbit will create a few simple recurring routines matched to the way you plan to use OpenClaw."
                  checked={Boolean(form.createStarterAutomations)}
                  onChange={(checked) => setForm((current) => current ? { ...current, createStarterAutomations: checked } : current)}
                  colors={colors}
                />
              </div>

              <div
                style={{
                  borderRadius: 18,
                  padding: 14,
                  background: colors.surfaceHover,
                  border: `1px solid ${colors.containerBorder}`,
                }}
              >
                <button
                  onClick={() => setShowAdvanced((current) => !current)}
                  className="flex items-center justify-between"
                  style={{ width: '100%', color: colors.textPrimary }}
                >
                  <span style={{ fontSize: 12, fontWeight: 800 }}>Advanced settings</span>
                  <span style={{ fontSize: 11, color: colors.textSecondary }}>{showAdvanced ? 'Hide' : 'Show'}</span>
                </button>

                {showAdvanced && (
                  <div style={{ display: 'grid', gap: 12, marginTop: 14 }}>
                    {!environment.cliInstalled && environment.brewInstalled && environment.npmInstalled && (
                      <div>
                        <FieldLabel
                          title="How Orbit should install OpenClaw"
                          detail="Most people should leave this on Homebrew."
                          colors={colors}
                        />
                        <SegmentedChoice
                          value={form.installMethod || 'brew'}
                          onChange={(value) => setForm((current) => current ? { ...current, installMethod: value } : current)}
                          options={[
                            { value: 'brew', label: 'Homebrew' },
                            { value: 'npm', label: 'npm' },
                          ]}
                          colors={colors}
                        />
                      </div>
                    )}

                    <div>
                      <FieldLabel
                        title="App used to install some helpers"
                        detail="Leave this on npm unless someone told you to use something else."
                        colors={colors}
                      />
                      <SegmentedChoice
                        value={form.nodeManager}
                        onChange={(value) => setForm((current) => current ? { ...current, nodeManager: value } : current)}
                        options={[
                          { value: 'npm', label: 'npm' },
                          { value: 'pnpm', label: 'pnpm' },
                          { value: 'bun', label: 'bun' },
                        ]}
                        colors={colors}
                      />
                    </div>

                    {!isRemote && (
                      <>
                        <div>
                          <FieldLabel
                            title="How Orbit protects the local connection"
                            detail="Token is the recommended choice for most people."
                            colors={colors}
                          />
                          <SegmentedChoice
                            value={form.local?.gatewayAuth || 'token'}
                            onChange={(value) => setForm((current) => current ? {
                              ...current,
                              local: {
                                ...(current.local || {
                                  authChoice: provider.value,
                                  secret: '',
                                  gatewayAuth: value,
                                  gatewayPort: 18789,
                                  gatewayBind: 'loopback',
                                }),
                                gatewayAuth: value,
                              },
                            } : current)}
                            options={[
                              { value: 'token', label: 'Token (recommended)' },
                              { value: 'password', label: 'Password' },
                            ]}
                            colors={colors}
                          />
                        </div>

                        {(form.local?.gatewayAuth || 'token') === 'password' && (
                          <div>
                            <FieldLabel
                              title="Connection password"
                              detail="Only needed if you chose password protection above."
                              colors={colors}
                            />
                            <TextField
                              value={form.local?.gatewayPassword || ''}
                              onChange={(value) => setForm((current) => current ? {
                                ...current,
                                local: {
                                  ...(current.local || {
                                    authChoice: provider.value,
                                    secret: '',
                                    gatewayAuth: 'password',
                                    gatewayPort: 18789,
                                    gatewayBind: 'loopback',
                                  }),
                                  gatewayPassword: value,
                                },
                              } : current)}
                              placeholder="Choose a password"
                              colors={colors}
                              type="password"
                            />
                          </div>
                        )}

                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr 1fr',
                            gap: 12,
                          }}
                        >
                          <div>
                            <FieldLabel title="Connection port" detail="Most people should leave this alone." colors={colors} />
                            <TextField
                              value={String(form.local?.gatewayPort || 18789)}
                              onChange={(value) => setForm((current) => current ? {
                                ...current,
                                local: {
                                  ...(current.local || {
                                    authChoice: provider.value,
                                    secret: '',
                                    gatewayAuth: 'token',
                                    gatewayPort: 18789,
                                    gatewayBind: 'loopback',
                                  }),
                                  gatewayPort: Number.parseInt(value || '18789', 10) || 18789,
                                },
                              } : current)}
                              colors={colors}
                              type="number"
                            />
                          </div>
                          <div>
                            <FieldLabel title="Who can reach this OpenClaw setup" detail="Loopback keeps it available only on this Mac." colors={colors} />
                            <SegmentedChoice
                              value={form.local?.gatewayBind || 'loopback'}
                              onChange={(value) => setForm((current) => current ? {
                                ...current,
                                local: {
                                  ...(current.local || {
                                    authChoice: provider.value,
                                    secret: '',
                                    gatewayAuth: 'token',
                                    gatewayPort: 18789,
                                    gatewayBind: value,
                                  }),
                                  gatewayBind: value,
                                },
                              } : current)}
                              options={[
                                { value: 'loopback', label: 'Only this Mac' },
                                { value: 'lan', label: 'LAN' },
                                { value: 'tailnet', label: 'Tailnet' },
                                { value: 'auto', label: 'Auto' },
                              ]}
                              colors={colors}
                            />
                          </div>
                        </div>
                      </>
                    )}

                    <ToggleRow
                      label="Skip advanced channels for now"
                      detail="Recommended. You can turn these on later if you need them."
                      checked={Boolean(form.skipChannels)}
                      onChange={(checked) => setForm((current) => current ? { ...current, skipChannels: checked } : current)}
                      colors={colors}
                    />
                    <ToggleRow
                      label="Skip extra health checks"
                      detail="Not recommended. Only use this if you are troubleshooting."
                      checked={Boolean(form.skipHealthChecks)}
                      onChange={(checked) => setForm((current) => current ? { ...current, skipHealthChecks: checked } : current)}
                      colors={colors}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div style={{ display: 'grid', gap: 14 }}>
              <div
                style={{
                  borderRadius: 20,
                  padding: 16,
                  background: colors.surfaceHover,
                  border: `1px solid ${colors.containerBorder}`,
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 800, color: colors.textPrimary }}>Orbit will do this for you</div>
                <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
                  <div style={{ fontSize: 11, color: colors.textSecondary }}>Use style: <span style={{ color: colors.textPrimary }}>{selectedPersona.title}</span></div>
                  <div style={{ fontSize: 11, color: colors.textSecondary }}>Setup location: <span style={{ color: colors.textPrimary }}>{isRemote ? 'An existing remote OpenClaw setup' : 'This Mac'}</span></div>
                  <div style={{ fontSize: 11, color: colors.textSecondary }}>Main folder: <span style={{ color: colors.textPrimary }}>{form.workspacePath}</span></div>
                  {!isRemote && provider.defaultModel && (
                    <div style={{ fontSize: 11, color: colors.textSecondary }}>
                      Starting model: <span style={{ color: colors.textPrimary }}>{provider.defaultModel}</span>
                    </div>
                  )}
                  <div style={{ fontSize: 11, color: colors.textSecondary }}>
                    Privacy:
                    <span style={{ color: colors.textPrimary }}>
                      {isRemote
                        ? ` ${form.remote?.token?.trim() ? 'using the access code you provided' : 'using the remote setup without an access code'}`
                        : ` ${(form.local?.gatewayAuth || 'token') === 'token' ? 'recommended token protection' : 'password protection'} on ${form.local?.gatewayBind || 'loopback'}:${form.local?.gatewayPort || 18789}`}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: colors.textSecondary }}>
                    Helpers: <span style={{ color: colors.textPrimary }}>{form.installRecommendedSkills ? 'Orbit will add the recommended helper pack' : 'No helper pack will be added automatically'}</span>
                  </div>
                  <div style={{ fontSize: 11, color: colors.textSecondary }}>
                    Routines: <span style={{ color: colors.textPrimary }}>{form.createStarterAutomations ? selectedPersona.automationsLabel : 'No starter routines'}</span>
                  </div>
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
                <div className="flex items-center gap-3" style={{ color: colors.textPrimary }}>
                  <LockKey size={16} weight="fill" style={{ color: colors.accent }} />
                  <div style={{ fontSize: 13, fontWeight: 800 }}>Simple, safe defaults</div>
                </div>
                <div style={{ fontSize: 11, lineHeight: 1.65, color: colors.textSecondary, marginTop: 10 }}>
                  Orbit keeps setup local by default, protects the local connection, stores saved tokens securely where macOS allows it, and leaves advanced features out of the first run unless you ask for them.
                </div>
              </div>
            </div>
          )}

          {validationError && (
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
              {validationError}
            </div>
          )}

          {result && !result.ok && (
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
              {result.message}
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
                previousStep()
              }}
              colors={colors}
              disabled={running}
            />

            <div className="flex items-center gap-2 flex-wrap">
              {step < 3 ? (
                <SetupActionButton
                  label="Continue"
                  onClick={nextStep}
                  colors={colors}
                  disabled={running}
                />
              ) : (
                <>
                  <SecondaryButton
                    label="Enter Orbit for now"
                    onClick={() => dismissWelcome()}
                    colors={colors}
                    disabled={running}
                  />
                  <SetupActionButton
                    label="Set everything up"
                    onClick={() => void startSetup()}
                    colors={colors}
                    disabled={running}
                    busy={running}
                  />
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
