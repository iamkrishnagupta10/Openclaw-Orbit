import React, { useEffect, useMemo, useState } from 'react'
import {
  Browser,
  HeadCircuit,
  Key,
  MagicWand,
  RocketLaunch,
  ShieldCheck,
  SpinnerGap,
  UserCircle,
} from '@phosphor-icons/react'
import type {
  GuidedSetupAuthChoice,
  GuidedSetupEvent,
  GuidedSetupInput,
  GuidedSetupPersona,
  GuidedSetupResult,
} from '../../shared/types'
import { useSessionStore } from '../stores/sessionStore'
import { loadOrbitOnboardingProfile, saveOrbitOnboardingProfile, type OrbitAutonomyLevel, type OrbitBrowserPreference } from '../onboardingProfile'
import { useColors } from '../theme'

type WizardStep = 'welcome' | 'identity' | 'trust' | 'account' | 'review' | 'install' | 'done'

type ProviderCard = {
  id: GuidedSetupAuthChoice
  title: string
  helper: string
  dashboardUrl: string
  docsUrl: string
  placeholder: string
}

type AppChoice = {
  id: string
  label: string
}

const STEP_ORDER: WizardStep[] = ['welcome', 'identity', 'trust', 'account', 'review', 'install', 'done']

const PERSONA_CHOICES: Array<{ id: GuidedSetupPersona; label: string; detail: string }> = [
  { id: 'general', label: 'Everyday help', detail: 'Writing, browsing, planning, and daily tasks.' },
  { id: 'coder', label: 'Build software', detail: 'Code, bugs, repos, docs, and shipping faster.' },
  { id: 'student', label: 'Study and learn', detail: 'Notes, PDFs, revision, homework, and explanations.' },
  { id: 'founder', label: 'Run a business', detail: 'Planning, writing, decisions, and execution.' },
  { id: 'researcher', label: 'Research deeply', detail: 'Source checking, reading, and careful answers.' },
  { id: 'operator', label: 'Keep things running', detail: 'Checklists, monitoring, reporting, and operations.' },
]

const AUTONOMY_CHOICES: Array<{ id: OrbitAutonomyLevel; label: string; detail: string }> = [
  { id: 'careful', label: 'Always ask me first', detail: 'Orbit can think and suggest, but asks before actions.' },
  { id: 'balanced', label: 'Help me, then confirm', detail: 'Orbit stays helpful, but still asks before important changes.' },
  { id: 'full', label: 'Let my agent act', detail: 'Orbit moves faster and auto-approves supported actions when possible.' },
]

const BROWSER_CHOICES: Array<{ id: OrbitBrowserPreference; label: string }> = [
  { id: 'safari', label: 'Safari' },
  { id: 'chrome', label: 'Chrome' },
  { id: 'arc', label: 'Arc' },
  { id: 'firefox', label: 'Firefox' },
  { id: 'edge', label: 'Edge' },
  { id: 'any', label: 'Any browser' },
]

const APP_CHOICES: AppChoice[] = [
  { id: 'github', label: 'GitHub' },
  { id: 'gmail', label: 'Gmail' },
  { id: 'calendar', label: 'Google Calendar' },
  { id: 'drive', label: 'Google Drive' },
  { id: 'notion', label: 'Notion' },
  { id: 'slack', label: 'Slack' },
  { id: 'figma', label: 'Figma' },
  { id: 'discord', label: 'Discord' },
]

const PROVIDERS: ProviderCard[] = [
  {
    id: 'openai-api-key',
    title: 'OpenAI',
    helper: 'Best if you want GPT models and the simplest general setup.',
    dashboardUrl: 'https://platform.openai.com/api-keys',
    docsUrl: 'https://platform.openai.com/docs/overview',
    placeholder: 'Paste your OpenAI API key',
  },
  {
    id: 'apiKey',
    title: 'Claude',
    helper: 'Best if you want Claude directly from Anthropic.',
    dashboardUrl: 'https://console.anthropic.com/settings/keys',
    docsUrl: 'https://docs.anthropic.com/en/docs/get-started',
    placeholder: 'Paste your Anthropic API key',
  },
  {
    id: 'gemini-api-key',
    title: 'Google Gemini',
    helper: 'Good if you already use Google AI Studio.',
    dashboardUrl: 'https://aistudio.google.com/app/apikey',
    docsUrl: 'https://ai.google.dev/gemini-api/docs',
    placeholder: 'Paste your Gemini API key',
  },
  {
    id: 'openrouter-api-key',
    title: 'OpenRouter',
    helper: 'One key that can reach many providers.',
    dashboardUrl: 'https://openrouter.ai/keys',
    docsUrl: 'https://openrouter.ai/docs/quickstart',
    placeholder: 'Paste your OpenRouter API key',
  },
]

function inferInstallMethod(brewInstalled: boolean, npmInstalled: boolean): GuidedSetupInput['installMethod'] | undefined {
  if (brewInstalled) return 'brew'
  if (npmInstalled) return 'npm'
  return undefined
}

function mapAutonomyToPermissionMode(autonomy: OrbitAutonomyLevel): 'ask' | 'auto' {
  return autonomy === 'full' ? 'auto' : 'ask'
}

function browserLabel(browser: OrbitBrowserPreference): string {
  return BROWSER_CHOICES.find((entry) => entry.id === browser)?.label || 'Any browser'
}

function appLabels(appIds: string[]): string[] {
  return appIds
    .map((appId) => APP_CHOICES.find((entry) => entry.id === appId)?.label || appId)
}

function ChipButton({
  label,
  active,
  onClick,
  colors,
}: {
  label: string
  active: boolean
  onClick: () => void
  colors: ReturnType<typeof useColors>
}) {
  return (
    <button
      onClick={onClick}
      style={{
        borderRadius: 999,
        padding: '9px 12px',
        border: `1px solid ${active ? colors.accent : colors.containerBorder}`,
        background: active ? colors.accentLight : colors.surfacePrimary,
        color: active ? colors.textPrimary : colors.textSecondary,
        fontSize: 12,
        fontWeight: active ? 700 : 500,
      }}
    >
      {label}
    </button>
  )
}

function PrimaryButton({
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

function StepChip({
  label,
  active,
  complete,
  colors,
}: {
  label: string
  active: boolean
  complete: boolean
  colors: ReturnType<typeof useColors>
}) {
  return (
    <div
      style={{
        borderRadius: 999,
        padding: '7px 11px',
        border: `1px solid ${active ? colors.accent : colors.containerBorder}`,
        background: active ? colors.accentLight : colors.surfaceHover,
        color: active ? colors.textPrimary : complete ? colors.statusComplete : colors.textTertiary,
        fontSize: 11,
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '0.06em',
      }}
    >
      {label}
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

function ResultLog({
  result,
  events,
  colors,
}: {
  result: GuidedSetupResult | null
  events: GuidedSetupEvent[]
  colors: ReturnType<typeof useColors>
}) {
  const logLines = result?.logs?.slice(-14) || []
  const eventLines = events.slice(-10).map((event) => `${event.phase} · ${event.message}`)
  const lines = logLines.length > 0 ? logLines : eventLines

  if (lines.length === 0) return null

  return (
    <div
      style={{
        borderRadius: 18,
        padding: 14,
        background: colors.codeBg,
        border: `1px solid ${colors.containerBorder}`,
        maxHeight: 220,
        overflowY: 'auto',
        fontSize: 11,
        lineHeight: 1.65,
        color: colors.textSecondary,
        whiteSpace: 'pre-wrap',
      }}
    >
      {lines.join('\n')}
    </div>
  )
}

export function EasySetupWizard() {
  const staticInfo = useSessionStore((s) => s.staticInfo)
  const dismissWelcome = useSessionStore((s) => s.dismissWelcome)
  const initStaticInfo = useSessionStore((s) => s.initStaticInfo)
  const loadConnectionSettings = useSessionStore((s) => s.loadConnectionSettings)
  const loadMarketplace = useSessionStore((s) => s.loadMarketplace)
  const setPreferredModel = useSessionStore((s) => s.setPreferredModel)
  const setPermissionMode = useSessionStore((s) => s.setPermissionMode)
  const addSystemMessage = useSessionStore((s) => s.addSystemMessage)
  const colors = useColors()

  const savedProfile = useMemo(() => loadOrbitOnboardingProfile(), [])
  const [step, setStep] = useState<WizardStep>('welcome')
  const [persona, setPersona] = useState<GuidedSetupPersona>('general')
  const [agentName, setAgentName] = useState(savedProfile?.agentName || 'Orbit')
  const [autonomy, setAutonomy] = useState<OrbitAutonomyLevel>(savedProfile?.autonomy || 'balanced')
  const [browser, setBrowser] = useState<OrbitBrowserPreference>(savedProfile?.browser || 'chrome')
  const [apps, setApps] = useState<string[]>(savedProfile?.apps || ['github', 'gmail'])
  const [mode, setMode] = useState<'local' | 'remote'>('local')
  const [provider, setProvider] = useState<GuidedSetupAuthChoice>('openai-api-key')
  const [secret, setSecret] = useState('')
  const [remoteUrl, setRemoteUrl] = useState('')
  const [remoteToken, setRemoteToken] = useState('')
  const [createAutomations, setCreateAutomations] = useState(true)
  const [installHelpers, setInstallHelpers] = useState(true)
  const [events, setEvents] = useState<GuidedSetupEvent[]>([])
  const [running, setRunning] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [result, setResult] = useState<GuidedSetupResult | null>(null)

  useEffect(() => {
    return window.openclawUI.onGuidedSetupEvent((event) => {
      setEvents((current) => [...current.slice(-40), event])
    })
  }, [])

  if (!staticInfo) return null

  const environment = staticInfo.environment
  const providerCard = PROVIDERS.find((entry) => entry.id === provider) || PROVIDERS[0]
  const installMethod = inferInstallMethod(environment.brewInstalled, environment.npmInstalled)

  const buildInput = (): GuidedSetupInput => ({
    persona,
    installMethod,
    workspacePath: environment.workspacePath,
    mode,
    nodeManager: 'npm',
    installDaemon: true,
    installRecommendedSkills: installHelpers,
    createStarterAutomations: createAutomations,
    skipChannels: true,
    skipHealthChecks: true,
    local: mode === 'local'
      ? {
          authChoice: provider,
          secret: secret.trim(),
          gatewayAuth: 'token',
          gatewayPort: 18789,
          gatewayBind: 'loopback',
        }
      : undefined,
    remote: mode === 'remote'
      ? {
          url: remoteUrl.trim(),
          token: remoteToken.trim() || undefined,
        }
      : undefined,
  })

  const validateStep = (): string | null => {
    if (step === 'identity' && agentName.trim().length === 0) {
      return 'Give your agent a name so Orbit can personalize the setup.'
    }
    if (step === 'account') {
      if (mode === 'remote' && remoteUrl.trim().length === 0) {
        return 'Paste the address for the OpenClaw machine you already have.'
      }
      if (mode === 'local' && secret.trim().length === 0) {
        return `Paste your ${providerCard.title} API key so Orbit can finish setup for you.`
      }
    }
    if ((step === 'review' || step === 'install') && !installMethod && mode === 'local' && !environment.cliInstalled) {
      return 'Orbit needs Homebrew or npm on this Mac so it can install OpenClaw for you.'
    }
    return null
  }

  const nextStep = () => {
    const error = validateStep()
    setValidationError(error)
    if (error) return
    const index = STEP_ORDER.indexOf(step)
    setStep(STEP_ORDER[Math.min(index + 1, STEP_ORDER.length - 1)])
  }

  const previousStep = () => {
    setValidationError(null)
    const index = STEP_ORDER.indexOf(step)
    setStep(STEP_ORDER[Math.max(index - 1, 0)])
  }

  const toggleApp = (appId: string) => {
    setApps((current) => current.includes(appId)
      ? current.filter((entry) => entry !== appId)
      : [...current, appId])
  }

  const finishSetup = async () => {
    const error = validateStep()
    setValidationError(error)
    if (error) return

    setRunning(true)
    setResult(null)
    setEvents([])
    setStep('install')

    try {
      const nextResult = await window.openclawUI.startGuidedSetup(buildInput())
      setResult(nextResult)
      await initStaticInfo()
      await loadConnectionSettings()
      await loadMarketplace(true).catch(() => {})

      if (!nextResult.ok) return

      if (nextResult.selectedDefaultModel) {
        await setPreferredModel(nextResult.selectedDefaultModel)
      }

      const profile = { agentName: agentName.trim(), autonomy, browser, apps }
      saveOrbitOnboardingProfile(profile)
      setPermissionMode(mapAutonomyToPermissionMode(autonomy))

      addSystemMessage([
        `${agentName.trim()} is ready.`,
        `Style: ${PERSONA_CHOICES.find((entry) => entry.id === persona)?.label || 'Everyday help'}.`,
        `Autonomy: ${AUTONOMY_CHOICES.find((entry) => entry.id === autonomy)?.label || 'Help me, then confirm'}.`,
        `Preferred browser: ${browserLabel(browser)}.`,
        apps.length > 0 ? `Favorite apps: ${appLabels(apps).join(', ')}.` : null,
      ].filter(Boolean).join('\n'))

      setStep('done')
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

  const currentStepIndex = STEP_ORDER.indexOf(step)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="flex items-center gap-3" style={{ color: colors.textPrimary }}>
        <MagicWand size={18} weight="fill" style={{ color: colors.accent }} />
        <div>
          <div style={{ fontSize: 15, fontWeight: 800 }}>Easy setup</div>
          <div style={{ fontSize: 11, color: colors.textSecondary, marginTop: 2 }}>
            This should feel like setting up a new Mac: plain English, one decision at a time, no terminal.
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {STEP_ORDER.filter((entry) => entry !== 'install' && entry !== 'done').map((entry, index) => (
          <StepChip
            key={entry}
            label={entry}
            active={step === entry || (step === 'install' && entry === 'review')}
            complete={index < currentStepIndex}
            colors={colors}
          />
        ))}
      </div>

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

      {(step === 'welcome') && (
        <div style={{ display: 'grid', gap: 14 }}>
          <div
            style={{
              borderRadius: 22,
              padding: 18,
              background: colors.surfaceHover,
              border: `1px solid ${colors.containerBorder}`,
            }}
          >
            <div style={{ fontSize: 22, fontWeight: 800, color: colors.textPrimary }}>
              Set up Orbit like a new Mac
            </div>
            <div style={{ fontSize: 12, lineHeight: 1.7, color: colors.textSecondary, marginTop: 10, maxWidth: 720 }}>
              Orbit will name your agent, connect your AI account, choose safe defaults, remember the browser and apps you use most, and keep the original floating Mac UI underneath this setup.
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 12,
            }}
          >
            {[
              ['Name your agent', 'Pick a friendly name for the assistant you want to use every day.'],
              ['Choose trust level', 'Decide whether Orbit should ask first or act automatically.'],
              ['Add your AI account', 'Paste one API key right here, with direct links to get it.'],
              ['Tailor your setup', 'Tell Orbit which browser and apps you use so the experience fits you.'],
            ].map(([title, detail]) => (
              <div
                key={title}
                style={{
                  borderRadius: 18,
                  padding: 14,
                  background: colors.surfacePrimary,
                  border: `1px solid ${colors.containerBorder}`,
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 800, color: colors.textPrimary }}>{title}</div>
                <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 8 }}>{detail}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {step === 'identity' && (
        <div style={{ display: 'grid', gap: 14 }}>
          <div
            style={{
              borderRadius: 20,
              padding: 16,
              background: colors.surfaceHover,
              border: `1px solid ${colors.containerBorder}`,
            }}
          >
            <div className="flex items-center gap-2" style={{ color: colors.textPrimary }}>
              <UserCircle size={16} weight="fill" style={{ color: colors.accent }} />
              <div style={{ fontSize: 14, fontWeight: 800 }}>Name your agent</div>
            </div>
            <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 8 }}>
              This is just the friendly name Orbit will use in the app.
            </div>
            <div style={{ marginTop: 12 }}>
              <TextField
                value={agentName}
                onChange={setAgentName}
                placeholder="Example: Nova, Atlas, Orbit, Scout"
                colors={colors}
              />
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 12,
            }}
          >
            {PERSONA_CHOICES.map((choice) => {
              const active = choice.id === persona
              return (
                <button
                  key={choice.id}
                  onClick={() => setPersona(choice.id)}
                  style={{
                    textAlign: 'left',
                    borderRadius: 18,
                    padding: 14,
                    background: active ? colors.accentLight : colors.surfacePrimary,
                    border: `1px solid ${active ? colors.accent : colors.containerBorder}`,
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 800, color: colors.textPrimary }}>{choice.label}</div>
                  <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 8 }}>{choice.detail}</div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {step === 'trust' && (
        <div style={{ display: 'grid', gap: 14 }}>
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
              <div style={{ fontSize: 14, fontWeight: 800 }}>How much power should your agent have?</div>
            </div>
            <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 8 }}>
              You can change this later. The safe starting choice is “Help me, then confirm”.
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 12,
            }}
          >
            {AUTONOMY_CHOICES.map((choice) => {
              const active = choice.id === autonomy
              return (
                <button
                  key={choice.id}
                  onClick={() => setAutonomy(choice.id)}
                  style={{
                    textAlign: 'left',
                    borderRadius: 18,
                    padding: 14,
                    background: active ? colors.accentLight : colors.surfacePrimary,
                    border: `1px solid ${active ? colors.accent : colors.containerBorder}`,
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 800, color: colors.textPrimary }}>{choice.label}</div>
                  <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 8 }}>{choice.detail}</div>
                </button>
              )
            })}
          </div>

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
            <div className="flex items-center gap-2" style={{ color: colors.textPrimary }}>
              <Browser size={16} weight="fill" style={{ color: colors.accent }} />
              <div style={{ fontSize: 14, fontWeight: 800 }}>What browser do you usually use?</div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {BROWSER_CHOICES.map((choice) => (
                <ChipButton
                  key={choice.id}
                  label={choice.label}
                  active={choice.id === browser}
                  onClick={() => setBrowser(choice.id)}
                  colors={colors}
                />
              ))}
            </div>
            <div style={{ fontSize: 11, color: colors.textSecondary, lineHeight: 1.6 }}>
              Orbit will remember this so setup tips and future helpers feel more natural.
            </div>
          </div>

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
            <div style={{ fontSize: 14, fontWeight: 800, color: colors.textPrimary }}>Which apps do you use most?</div>
            <div style={{ fontSize: 11, color: colors.textSecondary, lineHeight: 1.6 }}>
              Pick the tools you care about so Orbit can choose better helpers and starter routines.
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {APP_CHOICES.map((choice) => (
                <ChipButton
                  key={choice.id}
                  label={choice.label}
                  active={apps.includes(choice.id)}
                  onClick={() => toggleApp(choice.id)}
                  colors={colors}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {step === 'account' && (
        <div style={{ display: 'grid', gap: 14 }}>
          <div
            style={{
              borderRadius: 20,
              padding: 16,
              background: colors.surfaceHover,
              border: `1px solid ${colors.containerBorder}`,
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 800, color: colors.textPrimary }}>Where should Orbit set this up?</div>
            <div style={{ fontSize: 11, color: colors.textSecondary, lineHeight: 1.6, marginTop: 8 }}>
              Most people should choose This Mac.
            </div>
            <div className="flex items-center gap-2 flex-wrap" style={{ marginTop: 12 }}>
              <ChipButton label="This Mac" active={mode === 'local'} onClick={() => setMode('local')} colors={colors} />
              <ChipButton label="Another OpenClaw machine" active={mode === 'remote'} onClick={() => setMode('remote')} colors={colors} />
            </div>
          </div>

          {mode === 'remote' ? (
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
              <div style={{ fontSize: 14, fontWeight: 800, color: colors.textPrimary }}>Use an existing OpenClaw machine</div>
              <TextField value={remoteUrl} onChange={setRemoteUrl} placeholder="wss://your-openclaw.example.com" colors={colors} />
              <TextField value={remoteToken} onChange={setRemoteToken} placeholder="Paste token if you have one" colors={colors} type="password" />
            </div>
          ) : (
            <>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 12,
                }}
              >
                {PROVIDERS.map((entry) => {
                  const active = entry.id === provider
                  return (
                    <button
                      key={entry.id}
                      onClick={() => setProvider(entry.id)}
                      style={{
                        textAlign: 'left',
                        borderRadius: 18,
                        padding: 14,
                        background: active ? colors.accentLight : colors.surfacePrimary,
                        border: `1px solid ${active ? colors.accent : colors.containerBorder}`,
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 800, color: colors.textPrimary }}>{entry.title}</div>
                      <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 8 }}>{entry.helper}</div>
                    </button>
                  )
                })}
              </div>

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
                <div className="flex items-center gap-2" style={{ color: colors.textPrimary }}>
                  <Key size={16} weight="fill" style={{ color: colors.accent }} />
                  <div style={{ fontSize: 14, fontWeight: 800 }}>{providerCard.title} API key</div>
                </div>
                <TextField
                  value={secret}
                  onChange={setSecret}
                  placeholder={providerCard.placeholder}
                  colors={colors}
                  type="password"
                />
                <div style={{ fontSize: 11, color: colors.textSecondary, lineHeight: 1.6 }}>
                  Orbit uses this only to finish setup on this Mac. It does not send it into the chat history.
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <SecondaryButton label={`Open ${providerCard.title}`} onClick={() => void window.openclawUI.openExternal(providerCard.dashboardUrl)} colors={colors} />
                  <SecondaryButton label="Open simple guide" onClick={() => void window.openclawUI.openExternal(providerCard.docsUrl)} colors={colors} />
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {step === 'review' && (
        <div style={{ display: 'grid', gap: 14 }}>
          <div
            style={{
              borderRadius: 20,
              padding: 16,
              background: colors.surfaceHover,
              border: `1px solid ${colors.containerBorder}`,
            }}
          >
            <div style={{ fontSize: 16, fontWeight: 800, color: colors.textPrimary }}>
              Orbit will do this for you
            </div>
            <div className="grid gap-2" style={{ marginTop: 12, fontSize: 12, lineHeight: 1.65, color: colors.textSecondary }}>
              <div>Agent name: <span style={{ color: colors.textPrimary }}>{agentName.trim()}</span></div>
              <div>Use style: <span style={{ color: colors.textPrimary }}>{PERSONA_CHOICES.find((entry) => entry.id === persona)?.label}</span></div>
              <div>Trust level: <span style={{ color: colors.textPrimary }}>{AUTONOMY_CHOICES.find((entry) => entry.id === autonomy)?.label}</span></div>
              <div>Preferred browser: <span style={{ color: colors.textPrimary }}>{browserLabel(browser)}</span></div>
              <div>Apps you use: <span style={{ color: colors.textPrimary }}>{apps.length > 0 ? appLabels(apps).join(', ') : 'None selected'}</span></div>
              <div>Setup location: <span style={{ color: colors.textPrimary }}>{mode === 'local' ? 'This Mac' : 'Another OpenClaw machine'}</span></div>
              <div>Helpers: <span style={{ color: colors.textPrimary }}>{installHelpers ? 'Orbit will add recommended helpers' : 'Skip helpers for now'}</span></div>
              <div>Routines: <span style={{ color: colors.textPrimary }}>{createAutomations ? 'Orbit will add starter routines' : 'No starter routines'}</span></div>
            </div>
          </div>

          <div
            style={{
              borderRadius: 20,
              padding: 16,
              background: colors.surfaceHover,
              border: `1px solid ${colors.containerBorder}`,
              display: 'grid',
              gap: 10,
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 800, color: colors.textPrimary }}>Simple choices</div>
            <label className="flex items-center gap-2 text-[12px]" style={{ color: colors.textPrimary }}>
              <input type="checkbox" checked={installHelpers} onChange={(event) => setInstallHelpers(event.target.checked)} />
              Add recommended helpers for how I use Orbit
            </label>
            <label className="flex items-center gap-2 text-[12px]" style={{ color: colors.textPrimary }}>
              <input type="checkbox" checked={createAutomations} onChange={(event) => setCreateAutomations(event.target.checked)} />
              Add starter routines automatically
            </label>
          </div>
        </div>
      )}

      {step === 'install' && (
        <div
          style={{
            borderRadius: 22,
            padding: 18,
            background: colors.surfaceHover,
            border: `1px solid ${colors.containerBorder}`,
          }}
        >
          <div className="flex items-center gap-3" style={{ color: colors.textPrimary }}>
            {running ? <SpinnerGap size={18} className="animate-spin" style={{ color: colors.accent }} /> : <HeadCircuit size={18} weight="fill" style={{ color: colors.accent }} />}
            <div style={{ fontSize: 16, fontWeight: 800 }}>
              {running ? 'Orbit is setting everything up' : result?.ok ? 'Setup finished' : 'Setup needs attention'}
            </div>
          </div>

          <div style={{ fontSize: 12, lineHeight: 1.65, color: colors.textSecondary, marginTop: 10 }}>
            {running
              ? 'Orbit is installing and configuring OpenClaw in the background. No terminal wizard should appear.'
              : result?.ok
                ? result.message
                : result?.message || 'Orbit could not finish setup yet.'}
          </div>

          <div style={{ marginTop: 16 }}>
            <ResultLog result={result} events={events} colors={colors} />
          </div>

          {!running && result && !result.ok && (
            <div className="flex items-center justify-between gap-3 flex-wrap" style={{ marginTop: 16 }}>
              <SecondaryButton label="Edit my setup choices" onClick={() => setStep('account')} colors={colors} />
              <div className="flex items-center gap-2 flex-wrap">
                <SecondaryButton label="Enter Orbit anyway" onClick={() => dismissWelcome()} colors={colors} />
                <PrimaryButton label="Try setup again" onClick={() => void finishSetup()} colors={colors} />
              </div>
            </div>
          )}
        </div>
      )}

      {step === 'done' && (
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
            <div style={{ fontSize: 16, fontWeight: 800 }}>{agentName.trim()} is ready.</div>
          </div>

          <div style={{ fontSize: 12, lineHeight: 1.65, color: colors.textSecondary, marginTop: 12 }}>
            OpenClaw is set up, Orbit knows how to reach it, and the original floating Mac UI is ready underneath this setup screen.
          </div>

          <div className="flex items-center gap-2 flex-wrap" style={{ marginTop: 16 }}>
            <PrimaryButton label="Enter Orbit" onClick={() => dismissWelcome()} colors={colors} />
          </div>
        </div>
      )}

      {step !== 'install' && step !== 'done' && (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <SecondaryButton
            label={step === 'welcome' ? 'Enter Orbit' : 'Back'}
            onClick={() => {
              if (step === 'welcome') {
                dismissWelcome()
                return
              }
              previousStep()
            }}
            colors={colors}
          />

          <PrimaryButton
            label={step === 'review' ? 'Set up my agent' : 'Continue'}
            onClick={() => {
              if (step === 'review') {
                void finishSetup()
                return
              }
              nextStep()
            }}
            colors={colors}
          />
        </div>
      )}
    </div>
  )
}
