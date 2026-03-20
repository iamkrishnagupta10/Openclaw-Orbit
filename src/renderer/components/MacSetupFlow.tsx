import React, { useEffect, useMemo, useState, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ArrowRight,
  ArrowLeft,
  ArrowSquareOut,
  Brain,
  Browser,
  CaretRight,
  ChatCircleDots,
  Check,
  CheckCircle,
  Code,
  Eye,
  Fingerprint,
  GameController,
  GlobeHemisphereWest,
  GraduationCap,
  Handshake,
  HeadCircuit,
  Key,
  Lightning,
  MagicWand,
  PaintBrush,
  Rocket,
  RocketLaunch,
  ShieldCheck,
  Sparkle,
  SpinnerGap,
  Star,
  TreeStructure,
  UserCircle,
  Wrench,
} from '@phosphor-icons/react'
import type {
  GuidedSetupAuthChoice,
  GuidedSetupEvent,
  GuidedSetupInput,
  GuidedSetupInstallMethod,
  GuidedSetupPersona,
  GuidedSetupResult,
  OpenClawEnvironmentSnapshot,
} from '../../shared/types'
import {
  loadOrbitOnboardingProfile,
  saveOrbitOnboardingProfile,
  type OrbitAutonomyLevel,
  type OrbitBrowserPreference,
} from '../onboardingProfile'
import { useSessionStore } from '../stores/sessionStore'
import { useColors, type ColorPalette } from '../theme'

// ─── Step definitions ───

type SetupStep =
  | 'welcome'
  | 'name'
  | 'persona'
  | 'power'
  | 'apps'
  | 'provider'
  | 'apikey'
  | 'review'
  | 'installing'
  | 'done'

const STEP_ORDER: SetupStep[] = [
  'welcome',
  'name',
  'persona',
  'power',
  'apps',
  'provider',
  'apikey',
  'review',
  'installing',
  'done',
]

// ─── Data ───

type PersonaCard = {
  id: GuidedSetupPersona
  icon: React.ReactNode
  title: string
  subtitle: string
  skills: string
}

const PERSONAS: PersonaCard[] = [
  {
    id: 'coder',
    icon: <Code size={28} weight="duotone" />,
    title: 'Developer',
    subtitle: 'Code, ship, debug, deploy',
    skills: 'Git, terminal, docs, browser helpers',
  },
  {
    id: 'student',
    icon: <GraduationCap size={28} weight="duotone" />,
    title: 'Student',
    subtitle: 'Study, notes, research, revision',
    skills: 'PDF reader, notes, flashcards, browser',
  },
  {
    id: 'founder',
    icon: <RocketLaunch size={28} weight="duotone" />,
    title: 'Founder',
    subtitle: 'Build, plan, write, execute',
    skills: 'Email, docs, writing, social, web',
  },
  {
    id: 'researcher',
    icon: <Brain size={28} weight="duotone" />,
    title: 'Researcher',
    subtitle: 'Read, analyze, cite, synthesize',
    skills: 'PDF, browser, notes, source checking',
  },
  {
    id: 'operator',
    icon: <Wrench size={28} weight="duotone" />,
    title: 'Ops / SysAdmin',
    subtitle: 'Monitor, automate, report',
    skills: 'Terminal, monitoring, health checks',
  },
  {
    id: 'general',
    icon: <Sparkle size={28} weight="duotone" />,
    title: 'Everyday',
    subtitle: 'Writing, browsing, planning',
    skills: 'Browser, docs, notes, writing',
  },
]

type PowerLevel = {
  id: OrbitAutonomyLevel
  icon: React.ReactNode
  title: string
  subtitle: string
  detail: string
}

const POWER_LEVELS: PowerLevel[] = [
  {
    id: 'careful',
    icon: <Eye size={28} weight="duotone" />,
    title: 'Supervised',
    subtitle: 'Always ask before acting',
    detail: 'Your agent thinks and suggests, but waits for your OK before doing anything.',
  },
  {
    id: 'balanced',
    icon: <Handshake size={28} weight="duotone" />,
    title: 'Collaborative',
    subtitle: 'Help first, then confirm',
    detail: 'Your agent handles small tasks on its own, but checks with you on important changes.',
  },
  {
    id: 'full',
    icon: <Lightning size={28} weight="duotone" />,
    title: 'Autonomous',
    subtitle: 'Full speed, minimal interruption',
    detail: 'Your agent moves fast and auto-approves supported actions. Best for experienced users.',
  },
]

type BrowserOption = { id: OrbitBrowserPreference; label: string }
const BROWSERS: BrowserOption[] = [
  { id: 'safari', label: 'Safari' },
  { id: 'chrome', label: 'Chrome' },
  { id: 'arc', label: 'Arc' },
  { id: 'brave', label: 'Brave' },
  { id: 'firefox', label: 'Firefox' },
  { id: 'edge', label: 'Edge' },
  { id: 'any', label: 'Any' },
]

type AppOption = { id: string; label: string; emoji: string }
const APPS: AppOption[] = [
  { id: 'github', label: 'GitHub', emoji: '' },
  { id: 'gmail', label: 'Gmail', emoji: '' },
  { id: 'calendar', label: 'Calendar', emoji: '' },
  { id: 'drive', label: 'Google Drive', emoji: '' },
  { id: 'notion', label: 'Notion', emoji: '' },
  { id: 'slack', label: 'Slack', emoji: '' },
  { id: 'figma', label: 'Figma', emoji: '' },
  { id: 'discord', label: 'Discord', emoji: '' },
  { id: 'vscode', label: 'VS Code', emoji: '' },
  { id: 'terminal', label: 'Terminal', emoji: '' },
  { id: 'whatsapp', label: 'WhatsApp', emoji: '' },
  { id: 'telegram', label: 'Telegram', emoji: '' },
]

type ProviderCard = {
  id: GuidedSetupAuthChoice
  title: string
  subtitle: string
  color: string
  placeholder: string
  dashboardUrl: string
  docsUrl: string
  steps: string[]
}

const PROVIDERS: ProviderCard[] = [
  {
    id: 'openai-api-key',
    title: 'OpenAI',
    subtitle: 'GPT-4o, GPT-5, o3 and more',
    color: '#10a37f',
    placeholder: 'sk-...',
    dashboardUrl: 'https://platform.openai.com/api-keys',
    docsUrl: 'https://platform.openai.com/docs/overview',
    steps: [
      'Go to platform.openai.com',
      'Sign in or create a free account',
      'Click API Keys in the left sidebar',
      'Click "Create new secret key"',
      'Copy the key and paste it below',
    ],
  },
  {
    id: 'apiKey',
    title: 'Anthropic (Claude)',
    subtitle: 'Claude Opus, Sonnet, Haiku',
    color: '#d97757',
    placeholder: 'sk-ant-...',
    dashboardUrl: 'https://console.anthropic.com/settings/keys',
    docsUrl: 'https://docs.anthropic.com/en/docs/get-started',
    steps: [
      'Go to console.anthropic.com',
      'Sign in or create your account',
      'Open Settings, then API Keys',
      'Click "Create Key"',
      'Copy and paste it below',
    ],
  },
  {
    id: 'gemini-api-key',
    title: 'Google Gemini',
    subtitle: 'Gemini 3 Pro, Flash, Ultra',
    color: '#4285f4',
    placeholder: 'AI...',
    dashboardUrl: 'https://aistudio.google.com/app/apikey',
    docsUrl: 'https://ai.google.dev/gemini-api/docs',
    steps: [
      'Go to aistudio.google.com',
      'Sign in with your Google account',
      'Click "Get API Key"',
      'Create a key in a new project',
      'Copy and paste it below',
    ],
  },
  {
    id: 'openrouter-api-key',
    title: 'OpenRouter',
    subtitle: 'One key, many AI models',
    color: '#6366f1',
    placeholder: 'sk-or-...',
    dashboardUrl: 'https://openrouter.ai/keys',
    docsUrl: 'https://openrouter.ai/docs/quickstart',
    steps: [
      'Go to openrouter.ai',
      'Sign in or create an account',
      'Go to Keys page',
      'Click "Create Key"',
      'Copy and paste it below',
    ],
  },
]

// ─── Animations ───

const pageVariants = {
  enter: (direction: number) => ({
    x: direction > 0 ? 120 : -120,
    opacity: 0,
    scale: 0.96,
  }),
  center: {
    x: 0,
    opacity: 1,
    scale: 1,
  },
  exit: (direction: number) => ({
    x: direction > 0 ? -120 : 120,
    opacity: 0,
    scale: 0.96,
  }),
}

const pageTransition = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 38,
  mass: 0.8,
}

const fadeUp = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.5, ease: [0.25, 0.46, 0.45, 0.94] },
}

// ─── Shared UI atoms ───

function ProgressDots({
  steps,
  current,
  colors,
}: {
  steps: SetupStep[]
  current: SetupStep
  colors: ColorPalette
}) {
  const visibleSteps = steps.filter((s) => s !== 'installing')
  const currentIndex = visibleSteps.indexOf(current)
  const installingIndex = visibleSteps.indexOf('review')

  return (
    <div className="flex items-center gap-2">
      {visibleSteps.map((step, i) => {
        const isActive = step === current || (current === 'installing' && step === 'review')
        const isComplete = i < (current === 'installing' ? installingIndex : currentIndex)
        const isDone = current === 'done'
        return (
          <motion.div
            key={step}
            animate={{
              width: isActive ? 28 : 8,
              background: isDone
                ? colors.statusComplete
                : isActive
                  ? colors.accent
                  : isComplete
                    ? colors.accent + '60'
                    : colors.surfaceSecondary,
            }}
            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
            style={{
              height: 8,
              borderRadius: 999,
            }}
          />
        )
      })}
    </div>
  )
}

function BigButton({
  label,
  onClick,
  colors,
  disabled = false,
  busy = false,
  variant = 'primary',
  icon,
}: {
  label: string
  onClick: () => void
  colors: ColorPalette
  disabled?: boolean
  busy?: boolean
  variant?: 'primary' | 'secondary' | 'ghost'
  icon?: React.ReactNode
}) {
  const bg =
    variant === 'primary'
      ? disabled
        ? colors.btnDisabled
        : colors.accent
      : variant === 'secondary'
        ? colors.surfacePrimary
        : 'transparent'
  const fg =
    variant === 'primary' ? colors.textOnAccent : colors.textPrimary
  const border =
    variant === 'ghost'
      ? `1px solid ${colors.containerBorder}`
      : variant === 'secondary'
        ? `1px solid ${colors.containerBorder}`
        : 'none'

  return (
    <motion.button
      whileHover={disabled ? {} : { scale: 1.02 }}
      whileTap={disabled ? {} : { scale: 0.98 }}
      onClick={onClick}
      disabled={disabled || busy}
      className="inline-flex items-center justify-center gap-2 font-semibold select-none"
      style={{
        borderRadius: 16,
        padding: '14px 28px',
        fontSize: 14,
        background: bg,
        color: fg,
        border,
        opacity: busy ? 0.85 : disabled ? 0.5 : 1,
        cursor: disabled ? 'default' : 'pointer',
        minWidth: 140,
      }}
    >
      {busy && <SpinnerGap size={16} className="animate-spin" />}
      {icon && !busy && icon}
      {label}
    </motion.button>
  )
}

function SelectCard({
  active,
  onClick,
  colors,
  children,
  style,
}: {
  active: boolean
  onClick: () => void
  colors: ColorPalette
  children: React.ReactNode
  style?: React.CSSProperties
}) {
  return (
    <motion.button
      whileHover={{ scale: 1.015 }}
      whileTap={{ scale: 0.985 }}
      onClick={onClick}
      className="text-left select-none"
      style={{
        borderRadius: 20,
        padding: '18px 20px',
        background: active ? colors.accentLight : colors.surfacePrimary,
        border: `2px solid ${active ? colors.accent : colors.containerBorder}`,
        position: 'relative',
        overflow: 'hidden',
        cursor: 'pointer',
        ...style,
      }}
    >
      {active && (
        <motion.div
          layoutId="card-check"
          style={{
            position: 'absolute',
            top: 10,
            right: 10,
            width: 22,
            height: 22,
            borderRadius: 999,
            background: colors.accent,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Check size={13} weight="bold" color={colors.textOnAccent} />
        </motion.div>
      )}
      {children}
    </motion.button>
  )
}

function Chip({
  label,
  active,
  onClick,
  colors,
}: {
  label: string
  active: boolean
  onClick: () => void
  colors: ColorPalette
}) {
  return (
    <motion.button
      whileHover={{ scale: 1.04 }}
      whileTap={{ scale: 0.96 }}
      onClick={onClick}
      className="select-none"
      style={{
        borderRadius: 999,
        padding: '10px 18px',
        fontSize: 13,
        fontWeight: active ? 700 : 500,
        background: active ? colors.accentLight : colors.surfacePrimary,
        color: active ? colors.textPrimary : colors.textSecondary,
        border: `1.5px solid ${active ? colors.accent : colors.containerBorder}`,
        cursor: 'pointer',
      }}
    >
      {label}
    </motion.button>
  )
}

function StepTitle({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      {...fadeUp}
      style={{ fontSize: 32, fontWeight: 800, lineHeight: 1.15, letterSpacing: '-0.02em' }}
    >
      {children}
    </motion.div>
  )
}

function StepSubtitle({ children, colors }: { children: React.ReactNode; colors: ColorPalette }) {
  return (
    <motion.div
      {...fadeUp}
      transition={{ ...fadeUp.transition, delay: 0.06 }}
      style={{
        fontSize: 15,
        lineHeight: 1.7,
        color: colors.textSecondary,
        maxWidth: 520,
        marginTop: 12,
      }}
    >
      {children}
    </motion.div>
  )
}

function ApiKeySteps({
  provider,
  colors,
}: {
  provider: ProviderCard
  colors: ColorPalette
}) {
  return (
    <div
      style={{
        borderRadius: 20,
        padding: '20px 22px',
        background: colors.surfaceHover,
        border: `1px solid ${colors.containerBorder}`,
      }}
    >
      <div
        style={{
          fontSize: 13,
          fontWeight: 700,
          color: colors.textPrimary,
          marginBottom: 14,
        }}
      >
        How to get your {provider.title} key
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {provider.steps.map((step, i) => (
          <div
            key={i}
            className="flex items-start gap-3"
            style={{ fontSize: 13, lineHeight: 1.6, color: colors.textSecondary }}
          >
            <div
              style={{
                width: 24,
                height: 24,
                borderRadius: 999,
                background: colors.surfacePrimary,
                border: `1px solid ${colors.containerBorder}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 11,
                fontWeight: 700,
                color: colors.textTertiary,
                flexShrink: 0,
                marginTop: 1,
              }}
            >
              {i + 1}
            </div>
            <span>{step}</span>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 flex-wrap" style={{ marginTop: 16 }}>
        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => void window.openclawUI.openExternal(provider.dashboardUrl)}
          className="inline-flex items-center gap-1.5 select-none"
          style={{
            borderRadius: 12,
            padding: '10px 16px',
            fontSize: 12,
            fontWeight: 600,
            background: provider.color + '18',
            color: colors.textPrimary,
            border: `1px solid ${provider.color}40`,
            cursor: 'pointer',
          }}
        >
          Open {provider.title}
          <ArrowSquareOut size={12} />
        </motion.button>
      </div>
    </div>
  )
}

function InstallLog({
  events,
  result,
  colors,
}: {
  events: GuidedSetupEvent[]
  result: GuidedSetupResult | null
  colors: ColorPalette
}) {
  const logLines = result?.logs?.slice(-20) || []
  const eventLines = events.slice(-12).map((e) => `${e.phase} · ${e.message}`)
  const lines = logLines.length > 0 ? logLines : eventLines
  if (lines.length === 0) return null

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      style={{
        borderRadius: 16,
        padding: '14px 16px',
        background: colors.codeBg,
        border: `1px solid ${colors.containerBorder}`,
        maxHeight: 200,
        overflowY: 'auto',
        fontSize: 11,
        lineHeight: 1.7,
        color: colors.textSecondary,
        fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
        whiteSpace: 'pre-wrap',
      }}
    >
      {lines.join('\n')}
    </motion.div>
  )
}

// ─── Main component ───

export function MacSetupFlow() {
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

  // ─── State ───
  const [step, setStep] = useState<SetupStep>('welcome')
  const [direction, setDirection] = useState(1)
  const [agentName, setAgentName] = useState(savedProfile?.agentName || '')
  const [persona, setPersona] = useState<GuidedSetupPersona>('general')
  const [autonomy, setAutonomy] = useState<OrbitAutonomyLevel>(savedProfile?.autonomy || 'balanced')
  const [browser, setBrowser] = useState<OrbitBrowserPreference>(savedProfile?.browser || 'chrome')
  const [apps, setApps] = useState<string[]>(savedProfile?.apps || [])
  const [provider, setProvider] = useState<GuidedSetupAuthChoice>('openai-api-key')
  const [secret, setSecret] = useState('')
  const [mode] = useState<'local' | 'remote'>('local')
  const [events, setEvents] = useState<GuidedSetupEvent[]>([])
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<GuidedSetupResult | null>(null)
  const [installHelpers, setInstallHelpers] = useState(true)
  const [createAutomations, setCreateAutomations] = useState(true)
  const [showApiGuide, setShowApiGuide] = useState(false)

  useEffect(() => {
    return window.openclawUI.onGuidedSetupEvent((event) => {
      setEvents((prev) => [...prev.slice(-50), event])
    })
  }, [])

  if (!staticInfo) return null

  const environment = staticInfo.environment
  const providerCard = PROVIDERS.find((p) => p.id === provider) || PROVIDERS[0]

  // ─── Navigation ───

  const goTo = (target: SetupStep) => {
    const fromIndex = STEP_ORDER.indexOf(step)
    const toIndex = STEP_ORDER.indexOf(target)
    setDirection(toIndex > fromIndex ? 1 : -1)
    setStep(target)
  }

  const next = () => {
    const i = STEP_ORDER.indexOf(step)
    if (i < STEP_ORDER.length - 1) goTo(STEP_ORDER[i + 1])
  }

  const back = () => {
    const i = STEP_ORDER.indexOf(step)
    if (i > 0) goTo(STEP_ORDER[i - 1])
  }

  const toggleApp = (id: string) => {
    setApps((prev) => (prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]))
  }

  // ─── Validation ───
  const canAdvance = (): boolean => {
    if (step === 'name') return agentName.trim().length > 0
    if (step === 'apikey') return secret.trim().length > 0
    return true
  }

  // ─── Install method ───
  const inferInstallMethod = (): GuidedSetupInstallMethod | undefined => {
    if (environment.brewInstalled) return 'brew'
    if (environment.npmInstalled) return 'npm'
    return undefined
  }

  // ─── Run setup ───
  const runSetup = async () => {
    setRunning(true)
    setResult(null)
    setEvents([])
    goTo('installing')

    const input: GuidedSetupInput = {
      persona,
      installMethod: inferInstallMethod(),
      workspacePath: environment.workspacePath,
      mode,
      nodeManager: 'npm',
      installDaemon: true,
      installRecommendedSkills: installHelpers,
      createStarterAutomations: createAutomations,
      skipChannels: true,
      skipHealthChecks: true,
      local: {
        authChoice: provider,
        secret: secret.trim(),
        gatewayAuth: 'token',
        gatewayPort: 18789,
        gatewayBind: 'loopback',
      },
    }

    try {
      const r = await window.openclawUI.startGuidedSetup(input)
      setResult(r)
      await initStaticInfo()
      await loadConnectionSettings()
      await loadMarketplace(true).catch(() => {})

      if (r.ok) {
        if (r.selectedDefaultModel) {
          await setPreferredModel(r.selectedDefaultModel)
        }

        const profile = { agentName: agentName.trim() || 'Orbit', autonomy, browser, apps }
        saveOrbitOnboardingProfile(profile)
        setPermissionMode(autonomy === 'full' ? 'auto' : 'ask')

        const personaLabel = PERSONAS.find((p) => p.id === persona)?.title || 'Everyday'
        const powerLabel = POWER_LEVELS.find((p) => p.id === autonomy)?.title || 'Collaborative'
        addSystemMessage(
          [
            `${agentName.trim() || 'Orbit'} is ready.`,
            `Profile: ${personaLabel}. Power: ${powerLabel}.`,
            `Browser: ${BROWSERS.find((b) => b.id === browser)?.label || 'Any'}.`,
            apps.length > 0 ? `Apps: ${apps.map((a) => APPS.find((ap) => ap.id === a)?.label || a).join(', ')}.` : null,
          ]
            .filter(Boolean)
            .join('\n'),
        )

        goTo('done')
      }
    } catch (err) {
      setResult({
        ok: false,
        runId: '',
        message: err instanceof Error ? err.message : String(err),
        logs: [],
        summary: [],
        environment,
        connectionSettings: await window.openclawUI.getConnectionSettings(),
      })
    } finally {
      setRunning(false)
    }
  }

  // ─── Detected state chip ───
  const detectedLabel = environment.cliInstalled
    ? `OpenClaw ${environment.cliVersion || ''} detected`
    : 'OpenClaw will be installed'

  // ─── Layout ───
  return (
    <div
      data-clui-ui
      className="no-drag"
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: `
          radial-gradient(ellipse at 20% 0%, ${colors.accentLight} 0%, transparent 50%),
          radial-gradient(ellipse at 80% 100%, ${colors.statusCompleteBg} 0%, transparent 40%),
          ${colors.containerBg}
        `,
        overflow: 'hidden',
        position: 'relative',
        borderRadius: 24,
        border: `1px solid ${colors.containerBorder}`,
      }}
    >
      {/* ─── Top bar ─── */}
      <div
        className="flex items-center justify-between"
        style={{
          padding: '16px 24px 0',
          flexShrink: 0,
        }}
      >
        <div className="flex items-center gap-2">
          <HeadCircuit size={16} weight="fill" style={{ color: colors.accent }} />
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: colors.accent,
            }}
          >
            OpenClaw Orbit
          </span>
        </div>
        {step !== 'welcome' && step !== 'done' && step !== 'installing' && (
          <motion.button
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => dismissWelcome()}
            style={{
              fontSize: 11,
              color: colors.textTertiary,
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '4px 8px',
            }}
          >
            Skip setup
          </motion.button>
        )}
      </div>

      {/* ─── Content area ─── */}
      <div
        style={{
          flex: 1,
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={step}
            custom={direction}
            variants={pageVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={pageTransition}
            style={{
              position: 'absolute',
              inset: 0,
              padding: '28px 32px',
              overflowY: 'auto',
              overflowX: 'hidden',
            }}
          >
            {/* ════════════════════════════════════════
                STEP: Welcome
            ════════════════════════════════════════ */}
            {step === 'welcome' && (
              <div
                className="flex flex-col items-center justify-center text-center"
                style={{ minHeight: '100%', gap: 28, paddingTop: 30, paddingBottom: 20 }}
              >
                <motion.div
                  initial={{ scale: 0.6, opacity: 0, rotate: -10 }}
                  animate={{ scale: 1, opacity: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 200, damping: 18, delay: 0.1 }}
                >
                  <div
                    style={{
                      width: 88,
                      height: 88,
                      borderRadius: 24,
                      background: `linear-gradient(135deg, ${colors.accent}, ${colors.accent}cc)`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: `0 12px 40px ${colors.accent}40`,
                    }}
                  >
                    <HeadCircuit size={44} weight="fill" color="#fff" />
                  </div>
                </motion.div>

                <div>
                  <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2, duration: 0.5 }}
                    style={{
                      fontSize: 36,
                      fontWeight: 800,
                      color: colors.textPrimary,
                      lineHeight: 1.1,
                      letterSpacing: '-0.03em',
                    }}
                  >
                    Welcome to Orbit
                  </motion.div>
                  <motion.div
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.35, duration: 0.5 }}
                    style={{
                      fontSize: 15,
                      color: colors.textSecondary,
                      lineHeight: 1.7,
                      marginTop: 14,
                      maxWidth: 440,
                      margin: '14px auto 0',
                    }}
                  >
                    Your personal AI command center for OpenClaw.
                    <br />
                    Let's set things up in a few simple steps.
                  </motion.div>
                </div>

                {/* Machine info pill */}
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.5 }}
                  style={{
                    borderRadius: 16,
                    padding: '12px 20px',
                    background: colors.surfaceHover,
                    border: `1px solid ${colors.containerBorder}`,
                    fontSize: 12,
                    color: colors.textSecondary,
                    lineHeight: 1.6,
                  }}
                >
                  <span style={{ color: colors.textPrimary, fontWeight: 600 }}>
                    {environment.machineName || 'This Mac'}
                  </span>
                  {' · '}
                  {detectedLabel}
                </motion.div>

                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.65 }}
                >
                  <BigButton
                    label="Get Started"
                    onClick={next}
                    colors={colors}
                    icon={<ArrowRight size={16} />}
                  />
                </motion.div>

                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.8 }}
                  style={{
                    fontSize: 10,
                    color: colors.textTertiary,
                    marginTop: 4,
                  }}
                >
                  By Krishna Gupta · Misty Interactive Studios Inc
                </motion.div>
              </div>
            )}

            {/* ════════════════════════════════════════
                STEP: Name your agent
            ════════════════════════════════════════ */}
            {step === 'name' && (
              <div style={{ maxWidth: 520 }}>
                <StepTitle>
                  <span style={{ color: colors.textPrimary }}>Name your agent</span>
                </StepTitle>
                <StepSubtitle colors={colors}>
                  Give your AI assistant a name. This is how Orbit will refer to it.
                  You can always change this later.
                </StepSubtitle>

                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.15, duration: 0.4 }}
                  style={{ marginTop: 32 }}
                >
                  <input
                    value={agentName}
                    onChange={(e) => setAgentName(e.target.value)}
                    placeholder="e.g. Nova, Atlas, Scout, Orbit..."
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && canAdvance()) next()
                    }}
                    style={{
                      width: '100%',
                      borderRadius: 18,
                      border: `2px solid ${agentName.trim() ? colors.accent : colors.inputBorder}`,
                      background: colors.inputPillBg,
                      color: colors.textPrimary,
                      padding: '18px 22px',
                      fontSize: 18,
                      fontWeight: 600,
                      outline: 'none',
                      transition: 'border-color 0.2s',
                    }}
                  />
                </motion.div>

                {agentName.trim() && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    style={{
                      marginTop: 16,
                      fontSize: 13,
                      color: colors.textSecondary,
                    }}
                  >
                    Nice to meet you, <span style={{ color: colors.accent, fontWeight: 700 }}>{agentName.trim()}</span>
                  </motion.div>
                )}
              </div>
            )}

            {/* ════════════════════════════════════════
                STEP: Persona
            ════════════════════════════════════════ */}
            {step === 'persona' && (
              <div>
                <StepTitle>
                  <span style={{ color: colors.textPrimary }}>What will you use {agentName.trim() || 'your agent'} for?</span>
                </StepTitle>
                <StepSubtitle colors={colors}>
                  This helps Orbit install the right skills and automations for you.
                </StepSubtitle>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
                    gap: 12,
                    marginTop: 28,
                  }}
                >
                  {PERSONAS.map((p) => (
                    <SelectCard
                      key={p.id}
                      active={persona === p.id}
                      onClick={() => setPersona(p.id)}
                      colors={colors}
                    >
                      <div className="flex items-center gap-3" style={{ marginBottom: 8 }}>
                        <div style={{ color: persona === p.id ? colors.accent : colors.textTertiary }}>
                          {p.icon}
                        </div>
                        <div>
                          <div style={{ fontSize: 15, fontWeight: 700, color: colors.textPrimary }}>
                            {p.title}
                          </div>
                          <div style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
                            {p.subtitle}
                          </div>
                        </div>
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: colors.textTertiary,
                          borderTop: `1px solid ${colors.containerBorder}`,
                          paddingTop: 8,
                          marginTop: 4,
                        }}
                      >
                        {p.skills}
                      </div>
                    </SelectCard>
                  ))}
                </div>
              </div>
            )}

            {/* ════════════════════════════════════════
                STEP: Power / Autonomy
            ════════════════════════════════════════ */}
            {step === 'power' && (
              <div>
                <StepTitle>
                  <span style={{ color: colors.textPrimary }}>How much power for {agentName.trim() || 'your agent'}?</span>
                </StepTitle>
                <StepSubtitle colors={colors}>
                  Choose how independently your agent can act. You can always change this later.
                </StepSubtitle>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                    marginTop: 28,
                    maxWidth: 520,
                  }}
                >
                  {POWER_LEVELS.map((p) => (
                    <SelectCard
                      key={p.id}
                      active={autonomy === p.id}
                      onClick={() => setAutonomy(p.id)}
                      colors={colors}
                    >
                      <div className="flex items-start gap-4">
                        <div
                          style={{
                            color: autonomy === p.id ? colors.accent : colors.textTertiary,
                            marginTop: 2,
                            flexShrink: 0,
                          }}
                        >
                          {p.icon}
                        </div>
                        <div>
                          <div style={{ fontSize: 16, fontWeight: 700, color: colors.textPrimary }}>
                            {p.title}
                          </div>
                          <div style={{ fontSize: 13, color: colors.textSecondary, marginTop: 3 }}>
                            {p.subtitle}
                          </div>
                          <div style={{ fontSize: 12, color: colors.textTertiary, marginTop: 6, lineHeight: 1.6 }}>
                            {p.detail}
                          </div>
                        </div>
                      </div>
                    </SelectCard>
                  ))}
                </div>
              </div>
            )}

            {/* ════════════════════════════════════════
                STEP: Browser & Apps
            ════════════════════════════════════════ */}
            {step === 'apps' && (
              <div style={{ maxWidth: 560 }}>
                <StepTitle>
                  <span style={{ color: colors.textPrimary }}>Your browser and apps</span>
                </StepTitle>
                <StepSubtitle colors={colors}>
                  Tell Orbit what you use so it can tailor skills, automations, and suggestions to fit.
                </StepSubtitle>

                <div style={{ marginTop: 28 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: colors.textPrimary,
                      marginBottom: 12,
                    }}
                  >
                    Preferred browser
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {BROWSERS.map((b) => (
                      <Chip
                        key={b.id}
                        label={b.label}
                        active={browser === b.id}
                        onClick={() => setBrowser(b.id)}
                        colors={colors}
                      />
                    ))}
                  </div>
                </div>

                <div style={{ marginTop: 28 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: colors.textPrimary,
                      marginBottom: 4,
                    }}
                  >
                    Apps you use most
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: colors.textTertiary,
                      marginBottom: 14,
                    }}
                  >
                    Pick as many as you like. This helps Orbit suggest the right helpers.
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {APPS.map((a) => (
                      <Chip
                        key={a.id}
                        label={a.label}
                        active={apps.includes(a.id)}
                        onClick={() => toggleApp(a.id)}
                        colors={colors}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ════════════════════════════════════════
                STEP: Choose provider
            ════════════════════════════════════════ */}
            {step === 'provider' && (
              <div>
                <StepTitle>
                  <span style={{ color: colors.textPrimary }}>Connect an AI account</span>
                </StepTitle>
                <StepSubtitle colors={colors}>
                  OpenClaw needs an API key from one of these providers. Pick the one you have (or want to use).
                  Don't have one? We'll show you exactly how to get it.
                </StepSubtitle>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                    gap: 12,
                    marginTop: 28,
                  }}
                >
                  {PROVIDERS.map((p) => (
                    <SelectCard
                      key={p.id}
                      active={provider === p.id}
                      onClick={() => {
                        setProvider(p.id)
                        setSecret('')
                        setShowApiGuide(false)
                      }}
                      colors={colors}
                    >
                      <div
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 999,
                          background: p.color,
                          marginBottom: 10,
                        }}
                      />
                      <div style={{ fontSize: 15, fontWeight: 700, color: colors.textPrimary }}>
                        {p.title}
                      </div>
                      <div style={{ fontSize: 12, color: colors.textSecondary, marginTop: 4 }}>
                        {p.subtitle}
                      </div>
                    </SelectCard>
                  ))}
                </div>
              </div>
            )}

            {/* ════════════════════════════════════════
                STEP: Enter API key
            ════════════════════════════════════════ */}
            {step === 'apikey' && (
              <div style={{ maxWidth: 560 }}>
                <StepTitle>
                  <span style={{ color: colors.textPrimary }}>
                    Enter your{' '}
                    <span style={{ color: providerCard.color }}>{providerCard.title}</span> key
                  </span>
                </StepTitle>
                <StepSubtitle colors={colors}>
                  Paste your API key below. It stays on this Mac and is only used for setup.
                  It never enters the chat history.
                </StepSubtitle>

                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.12 }}
                  style={{ marginTop: 28 }}
                >
                  <input
                    value={secret}
                    onChange={(e) => setSecret(e.target.value)}
                    placeholder={providerCard.placeholder}
                    type="password"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && canAdvance()) next()
                    }}
                    style={{
                      width: '100%',
                      borderRadius: 18,
                      border: `2px solid ${secret.trim() ? colors.accent : colors.inputBorder}`,
                      background: colors.inputPillBg,
                      color: colors.textPrimary,
                      padding: '18px 22px',
                      fontSize: 15,
                      fontWeight: 500,
                      outline: 'none',
                      fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
                      transition: 'border-color 0.2s',
                    }}
                  />
                </motion.div>

                <div style={{ marginTop: 16 }}>
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setShowApiGuide(!showApiGuide)}
                    className="inline-flex items-center gap-1.5"
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: colors.accent,
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    {showApiGuide ? 'Hide' : 'Show'} step-by-step guide
                    <CaretRight
                      size={12}
                      style={{
                        transform: showApiGuide ? 'rotate(90deg)' : 'rotate(0deg)',
                        transition: 'transform 0.2s',
                      }}
                    />
                  </motion.button>
                </div>

                <AnimatePresence>
                  {showApiGuide && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.25 }}
                      style={{ marginTop: 16, overflow: 'hidden' }}
                    >
                      <ApiKeySteps provider={providerCard} colors={colors} />
                    </motion.div>
                  )}
                </AnimatePresence>

                <div
                  style={{
                    marginTop: 20,
                    padding: '14px 16px',
                    borderRadius: 14,
                    background: colors.surfaceHover,
                    border: `1px solid ${colors.containerBorder}`,
                    fontSize: 12,
                    lineHeight: 1.7,
                    color: colors.textTertiary,
                  }}
                >
                  <ShieldCheck
                    size={14}
                    weight="fill"
                    style={{ color: colors.statusComplete, display: 'inline', verticalAlign: 'middle', marginRight: 6 }}
                  />
                  Your key is stored locally on this Mac in OpenClaw's encrypted config.
                  Orbit never sends it to any external service.
                </div>
              </div>
            )}

            {/* ════════════════════════════════════════
                STEP: Review
            ════════════════════════════════════════ */}
            {step === 'review' && (
              <div style={{ maxWidth: 560 }}>
                <StepTitle>
                  <span style={{ color: colors.textPrimary }}>Ready to set up</span>
                </StepTitle>
                <StepSubtitle colors={colors}>
                  Here's what Orbit will do. Review and hit the button when you're ready.
                </StepSubtitle>

                <div
                  style={{
                    marginTop: 28,
                    borderRadius: 22,
                    padding: '20px 22px',
                    background: colors.surfaceHover,
                    border: `1px solid ${colors.containerBorder}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  {[
                    ['Agent name', agentName.trim() || 'Orbit'],
                    ['Profile', PERSONAS.find((p) => p.id === persona)?.title || 'Everyday'],
                    ['Power level', POWER_LEVELS.find((p) => p.id === autonomy)?.title || 'Collaborative'],
                    ['Browser', BROWSERS.find((b) => b.id === browser)?.label || 'Any'],
                    ['Apps', apps.length > 0 ? apps.map((a) => APPS.find((ap) => ap.id === a)?.label || a).join(', ') : 'None selected'],
                    ['AI provider', providerCard.title],
                    ['Location', 'This Mac'],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="flex items-center justify-between"
                      style={{ fontSize: 13, lineHeight: 1.6 }}
                    >
                      <span style={{ color: colors.textTertiary }}>{label}</span>
                      <span style={{ color: colors.textPrimary, fontWeight: 600 }}>{value}</span>
                    </div>
                  ))}
                </div>

                <div
                  style={{
                    marginTop: 16,
                    borderRadius: 18,
                    padding: '16px 20px',
                    background: colors.surfaceHover,
                    border: `1px solid ${colors.containerBorder}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <label
                    className="flex items-center gap-3"
                    style={{ fontSize: 13, color: colors.textPrimary, cursor: 'pointer' }}
                  >
                    <input
                      type="checkbox"
                      checked={installHelpers}
                      onChange={(e) => setInstallHelpers(e.target.checked)}
                      style={{ accentColor: colors.accent }}
                    />
                    Install recommended skills for my profile
                  </label>
                  <label
                    className="flex items-center gap-3"
                    style={{ fontSize: 13, color: colors.textPrimary, cursor: 'pointer' }}
                  >
                    <input
                      type="checkbox"
                      checked={createAutomations}
                      onChange={(e) => setCreateAutomations(e.target.checked)}
                      style={{ accentColor: colors.accent }}
                    />
                    Create starter automations
                  </label>
                </div>

                {!environment.cliInstalled && (
                  <div
                    style={{
                      marginTop: 16,
                      borderRadius: 14,
                      padding: '12px 16px',
                      background: colors.statusRunningBg,
                      border: `1px solid ${colors.accent}30`,
                      fontSize: 12,
                      lineHeight: 1.6,
                      color: colors.textSecondary,
                    }}
                  >
                    <Lightning size={13} weight="fill" style={{ color: colors.accent, display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />
                    Orbit will also install OpenClaw on this Mac using {environment.brewInstalled ? 'Homebrew' : 'npm'}.
                  </div>
                )}
              </div>
            )}

            {/* ════════════════════════════════════════
                STEP: Installing
            ════════════════════════════════════════ */}
            {step === 'installing' && (
              <div
                className="flex flex-col items-center justify-center text-center"
                style={{ minHeight: '100%', gap: 24, paddingTop: 40 }}
              >
                {running ? (
                  <>
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
                    >
                      <HeadCircuit size={52} weight="duotone" style={{ color: colors.accent }} />
                    </motion.div>
                    <div>
                      <div style={{ fontSize: 24, fontWeight: 800, color: colors.textPrimary }}>
                        Setting up {agentName.trim() || 'Orbit'}
                      </div>
                      <div style={{ fontSize: 14, color: colors.textSecondary, marginTop: 10, maxWidth: 400, margin: '10px auto 0' }}>
                        Orbit is installing OpenClaw, connecting your AI account, and tailoring everything to your preferences. This usually takes less than a minute.
                      </div>
                    </div>
                  </>
                ) : result && !result.ok ? (
                  <>
                    <div
                      style={{
                        width: 56,
                        height: 56,
                        borderRadius: 999,
                        background: colors.statusErrorBg,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <HeadCircuit size={28} weight="duotone" style={{ color: colors.statusError }} />
                    </div>
                    <div>
                      <div style={{ fontSize: 22, fontWeight: 800, color: colors.textPrimary }}>
                        Setup needs attention
                      </div>
                      <div style={{ fontSize: 13, color: colors.textSecondary, marginTop: 10, maxWidth: 440, margin: '10px auto 0', lineHeight: 1.7 }}>
                        {result.message}
                      </div>
                    </div>
                  </>
                ) : null}

                <div style={{ width: '100%', maxWidth: 500 }}>
                  <InstallLog events={events} result={result} colors={colors} />
                </div>

                {!running && result && !result.ok && (
                  <div className="flex items-center gap-3 flex-wrap">
                    <BigButton
                      label="Edit choices"
                      onClick={() => goTo('provider')}
                      colors={colors}
                      variant="secondary"
                    />
                    <BigButton
                      label="Try again"
                      onClick={() => void runSetup()}
                      colors={colors}
                    />
                    <BigButton
                      label="Enter Orbit anyway"
                      onClick={() => dismissWelcome()}
                      colors={colors}
                      variant="ghost"
                    />
                  </div>
                )}
              </div>
            )}

            {/* ════════════════════════════════════════
                STEP: Done
            ════════════════════════════════════════ */}
            {step === 'done' && (
              <div
                className="flex flex-col items-center justify-center text-center"
                style={{ minHeight: '100%', gap: 24, paddingTop: 20 }}
              >
                <motion.div
                  initial={{ scale: 0, rotate: -20 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 20, delay: 0.1 }}
                >
                  <div
                    style={{
                      width: 80,
                      height: 80,
                      borderRadius: 999,
                      background: `linear-gradient(135deg, ${colors.statusComplete}, ${colors.statusComplete}cc)`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: `0 12px 40px ${colors.statusComplete}40`,
                    }}
                  >
                    <CheckCircle size={44} weight="fill" color="#fff" />
                  </div>
                </motion.div>

                <div>
                  <motion.div
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.25 }}
                    style={{
                      fontSize: 32,
                      fontWeight: 800,
                      color: colors.textPrimary,
                      lineHeight: 1.1,
                    }}
                  >
                    {agentName.trim() || 'Orbit'} is ready
                  </motion.div>
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.4 }}
                    style={{
                      fontSize: 15,
                      color: colors.textSecondary,
                      lineHeight: 1.7,
                      marginTop: 12,
                      maxWidth: 400,
                      margin: '12px auto 0',
                    }}
                  >
                    OpenClaw is installed, your AI account is connected, and everything is
                    tailored for you. Start chatting!
                  </motion.div>
                </div>

                {result?.summary && result.summary.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 0.55 }}
                    style={{
                      borderRadius: 18,
                      padding: '14px 20px',
                      background: colors.surfaceHover,
                      border: `1px solid ${colors.containerBorder}`,
                      fontSize: 12,
                      lineHeight: 1.7,
                      color: colors.textSecondary,
                      textAlign: 'left',
                      maxWidth: 440,
                    }}
                  >
                    {result.summary.map((line, i) => (
                      <div key={i} className="flex items-start gap-2" style={{ marginTop: i > 0 ? 4 : 0 }}>
                        <CheckCircle size={14} weight="fill" style={{ color: colors.statusComplete, flexShrink: 0, marginTop: 2 }} />
                        <span>{line}</span>
                      </div>
                    ))}
                  </motion.div>
                )}

                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.65 }}
                >
                  <BigButton
                    label="Start using Orbit"
                    onClick={() => dismissWelcome()}
                    colors={colors}
                    icon={<Rocket size={16} />}
                  />
                </motion.div>

                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.8 }}
                  style={{ fontSize: 10, color: colors.textTertiary }}
                >
                  OpenClaw Orbit v{staticInfo.version} · Open Source · MIT License
                </motion.div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* ─── Bottom navigation bar ─── */}
      {step !== 'welcome' && step !== 'installing' && step !== 'done' && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center justify-between"
          style={{
            padding: '16px 32px 22px',
            flexShrink: 0,
            borderTop: `1px solid ${colors.containerBorder}`,
            background: colors.containerBg + 'e0',
            backdropFilter: 'blur(12px)',
          }}
        >
          <BigButton
            label="Back"
            onClick={back}
            colors={colors}
            variant="ghost"
            icon={<ArrowLeft size={14} />}
          />

          <ProgressDots steps={STEP_ORDER} current={step} colors={colors} />

          {step === 'review' ? (
            <BigButton
              label="Set up now"
              onClick={() => void runSetup()}
              colors={colors}
              icon={<MagicWand size={16} />}
            />
          ) : (
            <BigButton
              label="Continue"
              onClick={next}
              colors={colors}
              disabled={!canAdvance()}
              icon={<ArrowRight size={14} />}
            />
          )}
        </motion.div>
      )}
    </div>
  )
}
