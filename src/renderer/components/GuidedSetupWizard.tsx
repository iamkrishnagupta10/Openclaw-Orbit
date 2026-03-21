import React, { useEffect, useMemo, useState } from 'react'
import {
  Brain,
  Broadcast,
  CheckCircle,
  Code,
  GlobeHemisphereWest,
  GraduationCap,
  Key,
  RocketLaunch,
  ShieldCheck,
  Sparkle,
  SpinnerGap,
} from '@phosphor-icons/react'
import type {
  CatalogPlugin,
  GuidedSetupAuthChoice,
  GuidedSetupEvent,
  GuidedSetupInput,
  GuidedSetupInstallMethod,
  GuidedSetupPersona,
  ModelChoice,
  OpenClawEnvironmentSnapshot,
} from '../../shared/types'
import { useSessionStore } from '../stores/sessionStore'
import { useColors } from '../theme'

export type GuidedSetupStep = 'persona' | 'access' | 'review' | 'install' | 'personalize' | 'done'

type GuidedSetupWizardProps = {
  environment: OpenClawEnvironmentSnapshot
  models: ModelChoice[]
  marketplaceCatalog: CatalogPlugin[]
  marketplaceLoading: boolean
  step: GuidedSetupStep
  onStepChange: (step: GuidedSetupStep) => void
}

type WizardDraft = {
  persona: GuidedSetupPersona
  installMethod?: GuidedSetupInstallMethod
  mode: 'local' | 'remote'
  workspacePath: string
  authChoice: GuidedSetupAuthChoice
  secret: string
  remoteUrl: string
  remoteToken: string
  gatewayAuth: 'token' | 'password'
  gatewayPassword: string
  gatewayPort: number
  gatewayBind: 'loopback' | 'lan' | 'tailnet'
  nodeManager: 'npm' | 'pnpm' | 'bun'
  installDaemon: boolean
}

const PERSONAS: Array<{
  id: GuidedSetupPersona
  title: string
  subtitle: string
  icon: React.ReactNode
  highlights: string[]
}> = [
  {
    id: 'coder',
    title: 'Coder',
    subtitle: 'Code-first setup with reasoning models, terminal workflows, and dev-heavy starter skills.',
    icon: <Code size={18} weight="fill" />,
    highlights: ['Code and repo helpers', 'Deep reasoning models', 'Security-first defaults'],
  },
  {
    id: 'student',
    title: 'Student',
    subtitle: 'Study, summarize, organize notes, and get a lighter setup that feels approachable.',
    icon: <GraduationCap size={18} weight="fill" />,
    highlights: ['Study and note helpers', 'Clean UI defaults', 'Research-friendly setup'],
  },
  {
    id: 'researcher',
    title: 'Researcher',
    subtitle: 'Bias toward strong models, document workflows, and evidence-heavy exploration.',
    icon: <Brain size={18} weight="fill" />,
    highlights: ['Long-context models', 'Docs and research skills', 'Structured outputs'],
  },
  {
    id: 'operator',
    title: 'Operator',
    subtitle: 'Automation-minded profile for reporting, monitoring, inbox actions, and coordination.',
    icon: <Broadcast size={18} weight="fill" />,
    highlights: ['Automation starter pack', 'Ops-friendly skills', 'Safe gateway defaults'],
  },
  {
    id: 'creator',
    title: 'Creator',
    subtitle: 'Content, ideation, research, and publishing helpers without terminal-heavy assumptions.',
    icon: <Sparkle size={18} weight="fill" />,
    highlights: ['Creative workflows', 'Research and publishing skills', 'Simple setup path'],
  },
  {
    id: 'general',
    title: 'General',
    subtitle: 'Balanced setup for everyday OpenClaw use when you do a bit of everything.',
    icon: <RocketLaunch size={18} weight="fill" />,
    highlights: ['Balanced defaults', 'Starter skill bundle', 'Easy to adjust later'],
  },
]

const AUTH_OPTIONS: Array<{
  id: GuidedSetupAuthChoice
  title: string
  subtitle: string
  placeholder?: string
}> = [
  {
    id: 'anthropic-api-key',
    title: 'Anthropic API key',
    subtitle: 'Strong default for coding and reasoning-heavy local setups.',
    placeholder: 'sk-ant-...',
  },
  {
    id: 'anthropic-setup-token',
    title: 'Anthropic setup token',
    subtitle: 'Use OpenClaw’s token flow without opening the CLI wizard.',
    placeholder: 'anthropic setup token',
  },
  {
    id: 'openai-api-key',
    title: 'OpenAI API key',
    subtitle: 'Good default for broad general-purpose setups.',
    placeholder: 'sk-...',
  },
  {
    id: 'openrouter-api-key',
    title: 'OpenRouter API key',
    subtitle: 'Multi-provider routing and model variety.',
    placeholder: 'sk-or-...',
  },
  {
    id: 'gemini-api-key',
    title: 'Gemini API key',
    subtitle: 'Google-native setup with Gemini defaults.',
    placeholder: 'AIza...',
  },
  {
    id: 'skip',
    title: 'Set up later',
    subtitle: 'Create the machine and gateway first, then add a provider later.',
  },
]

const PERSONA_SKILL_KEYWORDS: Record<GuidedSetupPersona, string[]> = {
  coder: ['code', 'git', 'repo', 'dev', 'debug', 'security', 'docs'],
  student: ['study', 'notes', 'summary', 'pdf', 'research', 'writing'],
  researcher: ['research', 'web', 'docs', 'pdf', 'analysis', 'search'],
  operator: ['automation', 'ops', 'report', 'incident', 'monitor', 'slack'],
  creator: ['content', 'design', 'social', 'media', 'writing', 'image'],
  general: ['web', 'docs', 'notes', 'search', 'automation'],
}

const STEP_ORDER: GuidedSetupStep[] = ['persona', 'access', 'review', 'install', 'personalize', 'done']

function inferInstallMethod(environment: OpenClawEnvironmentSnapshot): GuidedSetupInstallMethod | undefined {
  if (environment.brewInstalled) return 'brew'
  if (environment.npmInstalled) return 'npm'
  return undefined
}

function getPersonaTitle(persona: GuidedSetupPersona): string {
  return PERSONAS.find((entry) => entry.id === persona)?.title || 'General'
}

function getAuthTitle(authChoice: GuidedSetupAuthChoice): string {
  return AUTH_OPTIONS.find((entry) => entry.id === authChoice)?.title || 'Set up later'
}

function recommendModel(persona: GuidedSetupPersona, models: ModelChoice[]): ModelChoice | null {
  if (models.length === 0) return null
  const priorities: Record<GuidedSetupPersona, string[]> = {
    coder: ['gpt-5', 'codex', 'sonnet', 'opus', 'claude', 'gemini'],
    student: ['mini', 'flash', 'sonnet', 'haiku', 'nano'],
    researcher: ['opus', 'pro', 'gpt-5', 'claude', 'gemini'],
    operator: ['gpt-5', 'sonnet', 'claude', 'mini'],
    creator: ['sonnet', 'pro', 'gemini', 'claude', 'gpt-5'],
    general: ['sonnet', 'gpt-5', 'claude', 'gemini', 'pro'],
  }

  const ranked = priorities[persona]
  const lowered = models.map((model) => ({ model, haystack: `${model.label} ${model.id}`.toLowerCase() }))
  for (const keyword of ranked) {
    const match = lowered.find((entry) => entry.haystack.includes(keyword))
    if (match) return match.model
  }
  return models[0]
}

function recommendSkillIds(persona: GuidedSetupPersona, catalog: CatalogPlugin[]): string[] {
  const keywords = PERSONA_SKILL_KEYWORDS[persona]
  const matches = catalog.filter((plugin) => {
    const haystack = [
      plugin.name,
      plugin.description,
      plugin.category || '',
      ...(plugin.tags || []),
    ]
      .join(' ')
      .toLowerCase()
    return keywords.some((keyword) => haystack.includes(keyword))
  })

  if (matches.length > 0) {
    return matches.slice(0, 6).map((plugin) => plugin.id)
  }

  return catalog.filter((plugin) => plugin.installable || plugin.installed).slice(0, 4).map((plugin) => plugin.id)
}

function WizardStepPill({
  label,
  active,
  complete,
}: {
  label: string
  active: boolean
  complete: boolean
}) {
  const colors = useColors()
  return (
    <div
      style={{
        borderRadius: 999,
        padding: '6px 10px',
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

function PersonaCard({
  selected,
  title,
  subtitle,
  icon,
  highlights,
  onClick,
}: {
  selected: boolean
  title: string
  subtitle: string
  icon: React.ReactNode
  highlights: string[]
  onClick: () => void
}) {
  const colors = useColors()
  return (
    <button
      onClick={onClick}
      style={{
        borderRadius: 20,
        padding: 16,
        background: selected ? colors.accentLight : colors.surfaceHover,
        border: `1px solid ${selected ? colors.accent : colors.containerBorder}`,
        textAlign: 'left',
        width: '100%',
      }}
    >
      <div className="flex items-center gap-2" style={{ color: selected ? colors.accent : colors.textSecondary }}>
        {icon}
        <div style={{ fontSize: 15, fontWeight: 700, color: colors.textPrimary }}>{title}</div>
      </div>
      <div style={{ fontSize: 12, lineHeight: 1.6, color: colors.textSecondary, marginTop: 8 }}>
        {subtitle}
      </div>
      <div className="flex flex-wrap gap-2" style={{ marginTop: 12 }}>
        {highlights.map((highlight) => (
          <span
            key={highlight}
            style={{
              borderRadius: 999,
              padding: '4px 8px',
              background: colors.surfacePrimary,
              color: colors.textSecondary,
              fontSize: 10,
              fontWeight: 600,
            }}
          >
            {highlight}
          </span>
        ))}
      </div>
    </button>
  )
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  const colors = useColors()
  return (
    <div style={{ fontSize: 11, fontWeight: 700, color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
      {children}
    </div>
  )
}

function TextField(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const colors = useColors()
  return (
    <input
      {...props}
      style={{
        width: '100%',
        borderRadius: 14,
        border: `1px solid ${colors.containerBorder}`,
        background: colors.surfacePrimary,
        color: colors.textPrimary,
        padding: '11px 12px',
        fontSize: 13,
        outline: 'none',
        ...(props.style || {}),
      }}
    />
  )
}

function SelectField(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  const colors = useColors()
  return (
    <select
      {...props}
      style={{
        width: '100%',
        borderRadius: 14,
        border: `1px solid ${colors.containerBorder}`,
        background: colors.surfacePrimary,
        color: colors.textPrimary,
        padding: '11px 12px',
        fontSize: 13,
        outline: 'none',
        ...(props.style || {}),
      }}
    />
  )
}

export function GuidedSetupWizard({
  environment,
  models,
  marketplaceCatalog,
  marketplaceLoading,
  step,
  onStepChange,
}: GuidedSetupWizardProps) {
  const colors = useColors()
  const initStaticInfo = useSessionStore((state) => state.initStaticInfo)
  const loadMarketplace = useSessionStore((state) => state.loadMarketplace)
  const installMarketplacePlugin = useSessionStore((state) => state.installMarketplacePlugin)
  const setPreferredModel = useSessionStore((state) => state.setPreferredModel)
  const dismissWelcome = useSessionStore((state) => state.dismissWelcome)

  const [draft, setDraft] = useState<WizardDraft>(() => ({
    persona: 'coder',
    installMethod: inferInstallMethod(environment),
    mode: 'local',
    workspacePath: environment.workspacePath,
    authChoice: 'anthropic-api-key',
    secret: '',
    remoteUrl: environment.gatewayUrl?.startsWith('ws://127.0.0.1:') ? '' : (environment.gatewayUrl || ''),
    remoteToken: '',
    gatewayAuth: 'token',
    gatewayPassword: '',
    gatewayPort: Number((environment.gatewayUrl || 'ws://127.0.0.1:18789').split(':').pop()) || 18789,
    gatewayBind: 'loopback',
    nodeManager: 'npm',
    installDaemon: true,
  }))
  const [runId, setRunId] = useState<string | null>(null)
  const [setupEvents, setSetupEvents] = useState<GuidedSetupEvent[]>([])
  const [setupError, setSetupError] = useState<string | null>(null)
  const [runningSetup, setRunningSetup] = useState(false)
  const [selectedModelId, setSelectedModelId] = useState<string>('')
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([])
  const [personalizationBusy, setPersonalizationBusy] = useState(false)

  const recommendedSkillIds = useMemo(
    () => recommendSkillIds(draft.persona, marketplaceCatalog),
    [draft.persona, marketplaceCatalog],
  )

  useEffect(() => {
    return window.openclawUI.onGuidedSetupEvent((event) => {
      setRunId((current) => current || event.runId)
      setSetupEvents((current) => [...current.slice(-23), event])
      if (event.level === 'error') {
        setSetupError(event.message)
      }
    })
  }, [])

  useEffect(() => {
    if (step !== 'personalize') return
    if (!selectedModelId && models.length > 0) {
      const recommended = recommendModel(draft.persona, models)
      if (recommended) {
        setSelectedModelId(recommended.id)
      }
    }
  }, [draft.persona, models, selectedModelId, step])

  useEffect(() => {
    if (step !== 'personalize') return
    setSelectedSkillIds((current) => (current.length > 0 ? current : recommendedSkillIds))
  }, [recommendedSkillIds, step])

  const canContinueFromAccess = useMemo(() => {
    if (!draft.workspacePath.trim()) return false
    if (draft.mode === 'remote') {
      return draft.remoteUrl.trim().length > 0
    }
    if (draft.gatewayAuth === 'password' && !draft.gatewayPassword.trim()) return false
    if (draft.authChoice !== 'skip' && !draft.secret.trim()) return false
    if (!environment.cliInstalled && !draft.installMethod) return false
    return true
  }, [draft, environment.cliInstalled])

  const buildInput = (): GuidedSetupInput => ({
    persona: draft.persona,
    installMethod: draft.installMethod,
    workspacePath: draft.workspacePath.trim(),
    mode: draft.mode,
    nodeManager: draft.nodeManager,
    installDaemon: draft.installDaemon,
    local: draft.mode === 'local'
      ? {
          authChoice: draft.authChoice,
          secret: draft.secret.trim() || undefined,
          gatewayAuth: draft.gatewayAuth,
          gatewayPassword: draft.gatewayPassword.trim() || undefined,
          gatewayPort: Number(draft.gatewayPort) || 18789,
          gatewayBind: draft.gatewayBind,
        }
      : undefined,
    remote: draft.mode === 'remote'
      ? {
          url: draft.remoteUrl.trim(),
          token: draft.remoteToken.trim() || undefined,
        }
      : undefined,
  })

  const startSetup = async () => {
    setRunId(null)
    setSetupEvents([])
    setSetupError(null)
    setRunningSetup(true)
    onStepChange('install')

    try {
      const result = await window.openclawUI.startGuidedSetup(buildInput())
      setRunId(result.runId)
      await initStaticInfo()
      await loadMarketplace(true).catch(() => {})
      if (result.ok) {
        onStepChange('personalize')
        return
      }
      setSetupError(result.message)
    } catch (error) {
      setSetupError(error instanceof Error ? error.message : String(error))
    } finally {
      setRunningSetup(false)
    }
  }

  const applyPersonalization = async () => {
    setPersonalizationBusy(true)
    setSetupError(null)

    try {
      if (selectedModelId) {
        await setPreferredModel(selectedModelId)
      }

      for (const plugin of marketplaceCatalog) {
        if (!selectedSkillIds.includes(plugin.id)) continue
        if (plugin.installed && !plugin.enabled) {
          await window.openclawUI.updateSkill(plugin.skillKey, { enabled: true })
          continue
        }
        if (!plugin.installed && plugin.installable) {
          await installMarketplacePlugin(plugin)
        }
      }

      await initStaticInfo()
      await loadMarketplace(true).catch(() => {})
      onStepChange('done')
    } catch (error) {
      setSetupError(error instanceof Error ? error.message : String(error))
    } finally {
      setPersonalizationBusy(false)
    }
  }

  const currentStepIndex = STEP_ORDER.indexOf(step)

  return (
    <div
      style={{
        marginTop: 24,
        borderRadius: 24,
        border: `1px solid ${colors.containerBorder}`,
        background: colors.surfaceHover,
        padding: 18,
      }}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div style={{ fontSize: 18, fontWeight: 800, color: colors.textPrimary }}>
            Guided setup, fully inside Orbit
          </div>
          <div style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 1.6, marginTop: 4, maxWidth: 620 }}>
            Orbit collects the choices in this UI, runs OpenClaw onboarding in the main process, and keeps credentials out of chat history and renderer logs.
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {STEP_ORDER.map((item, index) => (
            <WizardStepPill
              key={item}
              label={item}
              active={item === step}
              complete={index < currentStepIndex}
            />
          ))}
        </div>
      </div>

      {setupError && (
        <div
          style={{
            marginTop: 16,
            borderRadius: 16,
            padding: '12px 14px',
            background: colors.statusErrorBg,
            color: colors.statusError,
            fontSize: 12,
            lineHeight: 1.6,
          }}
        >
          {setupError}
        </div>
      )}

      {step === 'persona' && (
        <div style={{ marginTop: 18 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: colors.textPrimary }}>
            1. Choose the setup style
          </div>
          <div style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 1.6, marginTop: 6 }}>
            This sets the default recommendations for models, skills, and starter automation-style capabilities. You can still customize everything before finishing.
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 12,
              marginTop: 14,
            }}
          >
            {PERSONAS.map((persona) => (
              <PersonaCard
                key={persona.id}
                selected={draft.persona === persona.id}
                title={persona.title}
                subtitle={persona.subtitle}
                icon={persona.icon}
                highlights={persona.highlights}
                onClick={() => {
                  setDraft((current) => ({ ...current, persona: persona.id }))
                  onStepChange('access')
                }}
              />
            ))}
          </div>
        </div>
      )}

      {step === 'access' && (
        <div style={{ marginTop: 18 }}>
          <div className="flex items-center gap-2" style={{ color: colors.textPrimary }}>
            <ShieldCheck size={16} weight="fill" style={{ color: colors.accent }} />
            <div style={{ fontSize: 14, fontWeight: 700 }}>
              2. Secure machine setup
            </div>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1.1fr 0.9fr',
              gap: 16,
              marginTop: 14,
            }}
          >
            <div style={{ minWidth: 0 }}>
              {!environment.cliInstalled && (
                <div style={{ marginBottom: 16 }}>
                  <FieldLabel>Install method</FieldLabel>
                  <div className="flex gap-2 flex-wrap">
                    {(['brew', 'npm'] as GuidedSetupInstallMethod[]).map((method) => {
                      const available = method === 'brew' ? environment.brewInstalled : environment.npmInstalled
                      return (
                        <button
                          key={method}
                          onClick={() => available && setDraft((current) => ({ ...current, installMethod: method }))}
                          disabled={!available}
                          style={{
                            borderRadius: 999,
                            padding: '8px 12px',
                            border: `1px solid ${draft.installMethod === method ? colors.accent : colors.containerBorder}`,
                            background: draft.installMethod === method ? colors.accentLight : colors.surfacePrimary,
                            color: available ? colors.textPrimary : colors.textTertiary,
                            fontSize: 12,
                            fontWeight: 700,
                            opacity: available ? 1 : 0.5,
                          }}
                        >
                          {method === 'brew' ? 'Homebrew' : 'npm'}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <div style={{ marginBottom: 16 }}>
                <FieldLabel>Usage profile</FieldLabel>
                <SelectField
                  value={draft.persona}
                  onChange={(event) => setDraft((current) => ({ ...current, persona: event.target.value as GuidedSetupPersona }))}
                >
                  {PERSONAS.map((persona) => (
                    <option key={persona.id} value={persona.id}>{persona.title}</option>
                  ))}
                </SelectField>
              </div>

              <div style={{ marginBottom: 16 }}>
                <FieldLabel>Machine mode</FieldLabel>
                <div className="flex gap-2 flex-wrap">
                  {(['local', 'remote'] as const).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => setDraft((current) => ({ ...current, mode }))}
                      style={{
                        borderRadius: 999,
                        padding: '8px 12px',
                        border: `1px solid ${draft.mode === mode ? colors.accent : colors.containerBorder}`,
                        background: draft.mode === mode ? colors.accentLight : colors.surfacePrimary,
                        color: colors.textPrimary,
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      {mode === 'local' ? 'Local gateway on this Mac' : 'Remote gateway'}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ marginBottom: 16 }}>
                <FieldLabel>Workspace path</FieldLabel>
                <TextField
                  value={draft.workspacePath}
                  onChange={(event) => setDraft((current) => ({ ...current, workspacePath: event.target.value }))}
                  placeholder="~/.openclaw/workspace"
                />
              </div>

              {draft.mode === 'local' ? (
                <>
                  <div style={{ marginBottom: 16 }}>
                    <FieldLabel>Model provider</FieldLabel>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                        gap: 10,
                      }}
                    >
                      {AUTH_OPTIONS.map((option) => (
                        <button
                          key={option.id}
                          onClick={() => setDraft((current) => ({ ...current, authChoice: option.id, secret: '' }))}
                          style={{
                            borderRadius: 18,
                            padding: 14,
                            border: `1px solid ${draft.authChoice === option.id ? colors.accent : colors.containerBorder}`,
                            background: draft.authChoice === option.id ? colors.accentLight : colors.surfacePrimary,
                            textAlign: 'left',
                          }}
                        >
                          <div style={{ fontSize: 13, fontWeight: 700, color: colors.textPrimary }}>{option.title}</div>
                          <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 6 }}>{option.subtitle}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {draft.authChoice !== 'skip' && (
                    <div style={{ marginBottom: 16 }}>
                      <FieldLabel>
                        {draft.authChoice === 'anthropic-setup-token' ? 'Setup token' : 'Credential'}
                      </FieldLabel>
                      <TextField
                        type="password"
                        value={draft.secret}
                        onChange={(event) => setDraft((current) => ({ ...current, secret: event.target.value }))}
                        placeholder={AUTH_OPTIONS.find((option) => option.id === draft.authChoice)?.placeholder || 'Paste your credential'}
                      />
                    </div>
                  )}

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                      gap: 12,
                    }}
                  >
                    <div>
                      <FieldLabel>Gateway auth</FieldLabel>
                      <SelectField
                        value={draft.gatewayAuth}
                        onChange={(event) => setDraft((current) => ({ ...current, gatewayAuth: event.target.value as 'token' | 'password' }))}
                      >
                        <option value="token">Token (recommended)</option>
                        <option value="password">Password</option>
                      </SelectField>
                    </div>
                    <div>
                      <FieldLabel>Node manager</FieldLabel>
                      <SelectField
                        value={draft.nodeManager}
                        onChange={(event) => setDraft((current) => ({ ...current, nodeManager: event.target.value as 'npm' | 'pnpm' | 'bun' }))}
                      >
                        <option value="npm">npm</option>
                        <option value="pnpm">pnpm</option>
                        <option value="bun">bun</option>
                      </SelectField>
                    </div>
                    <div>
                      <FieldLabel>Gateway bind</FieldLabel>
                      <SelectField
                        value={draft.gatewayBind}
                        onChange={(event) => setDraft((current) => ({ ...current, gatewayBind: event.target.value as 'loopback' | 'lan' | 'tailnet' }))}
                      >
                        <option value="loopback">Loopback only</option>
                        <option value="lan">Local network</option>
                        <option value="tailnet">Tailnet</option>
                      </SelectField>
                    </div>
                    <div>
                      <FieldLabel>Gateway port</FieldLabel>
                      <TextField
                        type="number"
                        value={String(draft.gatewayPort)}
                        onChange={(event) => setDraft((current) => ({ ...current, gatewayPort: Number(event.target.value) || 18789 }))}
                      />
                    </div>
                  </div>

                  {draft.gatewayAuth === 'password' && (
                    <div style={{ marginTop: 16 }}>
                      <FieldLabel>Gateway password</FieldLabel>
                      <TextField
                        type="password"
                        value={draft.gatewayPassword}
                        onChange={(event) => setDraft((current) => ({ ...current, gatewayPassword: event.target.value }))}
                        placeholder="Create a strong gateway password"
                      />
                    </div>
                  )}
                </>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr',
                    gap: 12,
                  }}
                >
                  <div>
                    <FieldLabel>Remote gateway URL</FieldLabel>
                    <TextField
                      value={draft.remoteUrl}
                      onChange={(event) => setDraft((current) => ({ ...current, remoteUrl: event.target.value }))}
                      placeholder="wss://gateway.example.com"
                    />
                  </div>
                  <div>
                    <FieldLabel>Remote token</FieldLabel>
                    <TextField
                      type="password"
                      value={draft.remoteToken}
                      onChange={(event) => setDraft((current) => ({ ...current, remoteToken: event.target.value }))}
                      placeholder="Optional token"
                    />
                  </div>
                </div>
              )}
            </div>

            <div
              style={{
                borderRadius: 20,
                border: `1px solid ${colors.containerBorder}`,
                background: colors.surfacePrimary,
                padding: 16,
              }}
            >
              <div className="flex items-center gap-2" style={{ color: colors.textPrimary }}>
                <ShieldCheck size={16} weight="fill" style={{ color: colors.accent }} />
                <div style={{ fontSize: 14, fontWeight: 700 }}>Secure defaults</div>
              </div>
              <div style={{ fontSize: 12, lineHeight: 1.7, color: colors.textSecondary, marginTop: 10 }}>
                Orbit runs setup in the Electron main process and uses OpenClaw’s own onboarding internals. Credentials are not sent through chat prompts, not dropped into renderer logs, and not exposed through terminal copy-paste windows.
              </div>
              <div className="flex flex-col gap-3" style={{ marginTop: 14 }}>
                <div className="flex items-start gap-2">
                  <Key size={14} weight="fill" style={{ color: colors.statusComplete, marginTop: 2 }} />
                  <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary }}>
                    Token auth is the recommended default for local gateways. Orbit stores tokens in the app settings store using Electron safe storage when available.
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <GlobeHemisphereWest size={14} weight="fill" style={{ color: colors.statusComplete, marginTop: 2 }} />
                  <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary }}>
                    Loopback binding keeps the gateway on this machine unless you deliberately widen exposure.
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Sparkle size={14} weight="fill" style={{ color: colors.statusComplete, marginTop: 2 }} />
                  <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary }}>
                    Persona selection seeds the recommended models, skills, and starter automation-oriented capabilities after setup finishes.
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2" style={{ marginTop: 16, fontSize: 12, color: colors.textPrimary }}>
                <input
                  type="checkbox"
                  checked={draft.installDaemon}
                  onChange={(event) => setDraft((current) => ({ ...current, installDaemon: event.target.checked }))}
                />
                Install and manage the local gateway daemon automatically
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 flex-wrap" style={{ marginTop: 18 }}>
            <button
              onClick={() => onStepChange('persona')}
              style={{
                borderRadius: 999,
                padding: '9px 14px',
                border: `1px solid ${colors.containerBorder}`,
                background: colors.surfacePrimary,
                color: colors.textPrimary,
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              Back
            </button>
            <button
              onClick={() => onStepChange('review')}
              disabled={!canContinueFromAccess}
              style={{
                borderRadius: 999,
                padding: '9px 16px',
                background: colors.accent,
                color: colors.textOnAccent,
                fontSize: 12,
                fontWeight: 800,
                opacity: canContinueFromAccess ? 1 : 0.5,
              }}
            >
              Review setup
            </button>
          </div>
        </div>
      )}

      {step === 'review' && (
        <div style={{ marginTop: 18 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: colors.textPrimary }}>
            3. Review before Orbit configures this machine
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 12,
              marginTop: 14,
            }}
          >
            {[
              ['Profile', getPersonaTitle(draft.persona)],
              ['Mode', draft.mode === 'local' ? 'Local gateway on this Mac' : 'Remote gateway'],
              ['Workspace', draft.workspacePath],
              ['Provider', draft.mode === 'local' ? getAuthTitle(draft.authChoice) : 'Remote token flow'],
              ['Gateway auth', draft.mode === 'local' ? draft.gatewayAuth : 'Remote token'],
              ['Install daemon', draft.installDaemon ? 'Yes' : 'No'],
            ].map(([label, value]) => (
              <div
                key={label}
                style={{
                  borderRadius: 16,
                  border: `1px solid ${colors.containerBorder}`,
                  background: colors.surfacePrimary,
                  padding: 14,
                }}
              >
                <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.06em', color: colors.textTertiary }}>
                  {label}
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, color: colors.textPrimary, marginTop: 8 }}>
                  {value}
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              marginTop: 16,
              borderRadius: 18,
              background: colors.surfacePrimary,
              border: `1px solid ${colors.containerBorder}`,
              padding: 16,
            }}
          >
            <div className="flex items-center gap-2" style={{ color: colors.textPrimary }}>
              <ShieldCheck size={16} weight="fill" style={{ color: colors.accent }} />
              <div style={{ fontSize: 13, fontWeight: 800 }}>What happens next</div>
            </div>
            <div className="flex flex-col gap-2" style={{ marginTop: 12, fontSize: 12, lineHeight: 1.6, color: colors.textSecondary }}>
              <div>1. Orbit installs the CLI if this machine still needs it.</div>
              <div>2. Orbit runs OpenClaw onboarding in the main process with structured options, not a terminal wizard.</div>
              <div>3. Orbit saves the gateway URL and token back into its own secure connection settings.</div>
              <div>4. Orbit reconnects to the gateway, then lets you choose your model and starter skills in-app.</div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 flex-wrap" style={{ marginTop: 18 }}>
            <button
              onClick={() => onStepChange('access')}
              style={{
                borderRadius: 999,
                padding: '9px 14px',
                border: `1px solid ${colors.containerBorder}`,
                background: colors.surfacePrimary,
                color: colors.textPrimary,
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              Back
            </button>
            <button
              onClick={() => void startSetup()}
              style={{
                borderRadius: 999,
                padding: '9px 16px',
                background: colors.accent,
                color: colors.textOnAccent,
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              Install and configure in Orbit
            </button>
          </div>
        </div>
      )}

      {step === 'install' && (
        <div style={{ marginTop: 18 }}>
          <div className="flex items-center gap-2" style={{ color: colors.textPrimary }}>
            <SpinnerGap size={16} className={runningSetup ? 'animate-spin' : ''} style={{ color: colors.accent }} />
            <div style={{ fontSize: 14, fontWeight: 700 }}>
              4. Orbit is setting up OpenClaw
            </div>
          </div>
          <div style={{ fontSize: 12, lineHeight: 1.6, color: colors.textSecondary, marginTop: 8 }}>
            This stays inside the app window. Orbit is using OpenClaw’s onboarding internals and streaming progress back here in real time.
          </div>

          <div
            style={{
              marginTop: 14,
              borderRadius: 18,
              border: `1px solid ${colors.containerBorder}`,
              background: colors.codeBg,
              padding: 14,
              minHeight: 240,
              maxHeight: 300,
              overflowY: 'auto',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 11,
              color: colors.textSecondary,
              whiteSpace: 'pre-wrap',
            }}
          >
            {setupEvents.length === 0
              ? 'Waiting for setup output…'
              : setupEvents.map((event, index) => `${event.phase} · ${event.message}`).join('\n')}
          </div>

          {!runningSetup && setupError && (
            <div className="flex items-center justify-between gap-3 flex-wrap" style={{ marginTop: 16 }}>
              <button
                onClick={() => onStepChange('access')}
                style={{
                  borderRadius: 999,
                  padding: '9px 14px',
                  border: `1px solid ${colors.containerBorder}`,
                  background: colors.surfacePrimary,
                  color: colors.textPrimary,
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                Edit setup choices
              </button>
              <button
                onClick={() => void startSetup()}
                style={{
                  borderRadius: 999,
                  padding: '9px 16px',
                  background: colors.accent,
                  color: colors.textOnAccent,
                  fontSize: 12,
                  fontWeight: 800,
                }}
              >
                Retry
              </button>
            </div>
          )}
        </div>
      )}

      {step === 'personalize' && (
        <div style={{ marginTop: 18 }}>
          <div className="flex items-center gap-2" style={{ color: colors.textPrimary }}>
            <Sparkle size={16} weight="fill" style={{ color: colors.accent }} />
            <div style={{ fontSize: 14, fontWeight: 700 }}>
              5. Models, skills, and starter capabilities
            </div>
          </div>
          <div style={{ fontSize: 12, lineHeight: 1.6, color: colors.textSecondary, marginTop: 8 }}>
            OpenClaw is configured. Finish by choosing the default model for this Orbit session and the skill bundle that best matches the {getPersonaTitle(draft.persona).toLowerCase()} setup.
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '0.9fr 1.1fr',
              gap: 16,
              marginTop: 14,
            }}
          >
            <div
              style={{
                borderRadius: 20,
                border: `1px solid ${colors.containerBorder}`,
                background: colors.surfacePrimary,
                padding: 16,
              }}
            >
              <FieldLabel>Suggested model</FieldLabel>
              <SelectField
                value={selectedModelId}
                onChange={(event) => setSelectedModelId(event.target.value)}
                disabled={models.length === 0}
              >
                <option value="">Keep OpenClaw default</option>
                {models.map((model) => (
                  <option key={model.id} value={model.id}>{model.label}</option>
                ))}
              </SelectField>
              <div style={{ fontSize: 11, color: colors.textSecondary, lineHeight: 1.6, marginTop: 10 }}>
                {models.length === 0
                  ? 'Model list will populate once the gateway finishes syncing.'
                  : `Recommended for ${getPersonaTitle(draft.persona).toLowerCase()}: ${recommendModel(draft.persona, models)?.label || 'Use the OpenClaw default'}.`}
              </div>
            </div>

            <div
              style={{
                borderRadius: 20,
                border: `1px solid ${colors.containerBorder}`,
                background: colors.surfacePrimary,
                padding: 16,
              }}
            >
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: colors.textTertiary }}>
                    Starter skill bundle
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: colors.textPrimary, marginTop: 6 }}>
                    Recommended for {getPersonaTitle(draft.persona)}
                  </div>
                </div>
                <button
                  onClick={() => setSelectedSkillIds(recommendedSkillIds)}
                  style={{
                    borderRadius: 999,
                    padding: '7px 12px',
                    border: `1px solid ${colors.containerBorder}`,
                    background: colors.surfaceHover,
                    color: colors.textPrimary,
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  Select recommended
                </button>
              </div>

              <div
                style={{
                  marginTop: 12,
                  maxHeight: 260,
                  overflowY: 'auto',
                  display: 'grid',
                  gap: 10,
                }}
              >
                {marketplaceLoading && marketplaceCatalog.length === 0 && (
                  <div style={{ fontSize: 12, color: colors.textSecondary }}>Syncing skills from the gateway…</div>
                )}
                {!marketplaceLoading && marketplaceCatalog.length === 0 && (
                  <div style={{ fontSize: 12, color: colors.textSecondary }}>
                    No skills are available yet. You can finish setup now and add them later from the Skills panel.
                  </div>
                )}
                {marketplaceCatalog.map((plugin) => {
                  const checked = selectedSkillIds.includes(plugin.id)
                  const disabled = !plugin.installable && !plugin.installed
                  return (
                    <label
                      key={plugin.id}
                      className="flex items-start gap-3"
                      style={{
                        borderRadius: 14,
                        border: `1px solid ${checked ? colors.accent : colors.containerBorder}`,
                        background: checked ? colors.accentLight : colors.surfaceHover,
                        padding: 12,
                        opacity: disabled ? 0.55 : 1,
                      }}
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={checked}
                        onChange={(event) => {
                          setSelectedSkillIds((current) => {
                            if (event.target.checked) return [...current, plugin.id]
                            return current.filter((id) => id !== plugin.id)
                          })
                        }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: colors.textPrimary }}>{plugin.name}</div>
                        <div style={{ fontSize: 11, lineHeight: 1.6, color: colors.textSecondary, marginTop: 4 }}>
                          {plugin.description}
                        </div>
                      </div>
                    </label>
                  )
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 flex-wrap" style={{ marginTop: 18 }}>
            <button
              onClick={() => dismissWelcome()}
              style={{
                borderRadius: 999,
                padding: '9px 14px',
                border: `1px solid ${colors.containerBorder}`,
                background: colors.surfacePrimary,
                color: colors.textPrimary,
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              Skip for now
            </button>
            <button
              onClick={() => void applyPersonalization()}
              disabled={personalizationBusy}
              style={{
                borderRadius: 999,
                padding: '9px 16px',
                background: colors.accent,
                color: colors.textOnAccent,
                fontSize: 12,
                fontWeight: 800,
                opacity: personalizationBusy ? 0.6 : 1,
              }}
            >
              {personalizationBusy ? 'Applying…' : 'Apply model + starter pack'}
            </button>
          </div>
        </div>
      )}

      {step === 'done' && (
        <div style={{ marginTop: 18 }}>
          <div className="flex items-center gap-2" style={{ color: colors.textPrimary }}>
            <CheckCircle size={18} weight="fill" style={{ color: colors.statusComplete }} />
            <div style={{ fontSize: 16, fontWeight: 800 }}>
              OpenClaw Orbit is ready
            </div>
          </div>
          <div style={{ fontSize: 12, lineHeight: 1.7, color: colors.textSecondary, marginTop: 8, maxWidth: 620 }}>
            The machine is configured, Orbit knows how to reach the gateway, and your starter setup is in place. You can jump straight into the floating UI now and fine-tune anything later from Settings or Skills.
          </div>
          <div
            style={{
              marginTop: 16,
              borderRadius: 18,
              border: `1px solid ${colors.containerBorder}`,
              background: colors.surfacePrimary,
              padding: 16,
            }}
          >
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: colors.textTertiary }}>
              Setup summary
            </div>
            <div className="flex flex-col gap-2" style={{ marginTop: 10, fontSize: 12, lineHeight: 1.6, color: colors.textSecondary }}>
              <div>Profile: {getPersonaTitle(draft.persona)}</div>
              <div>Mode: {draft.mode === 'local' ? 'Local gateway on this Mac' : 'Remote gateway'}</div>
              <div>Workspace: {draft.workspacePath}</div>
              <div>Starter skills selected: {selectedSkillIds.length}</div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3" style={{ marginTop: 18 }}>
            <button
              onClick={() => dismissWelcome()}
              style={{
                borderRadius: 999,
                padding: '10px 16px',
                background: colors.accent,
                color: colors.textOnAccent,
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              Enter Orbit
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
