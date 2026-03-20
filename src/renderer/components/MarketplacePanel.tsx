import React, { useState, useMemo, useCallback, useEffect } from 'react'
import { X, MagnifyingGlass, SpinnerGap, ArrowClockwise, HeadCircuit, Compass, ArrowSquareOut, CheckCircle, WarningCircle, Package } from '@phosphor-icons/react'
import { useSessionStore } from '../stores/sessionStore'
import { useColors } from '../theme'
import type { CatalogPlugin, PluginStatus } from '../../shared/types'

const CLAWHUB_URL = 'https://clawhub.ai'

export function MarketplacePanel() {
  const colors = useColors()
  const catalog = useSessionStore((s) => s.marketplaceCatalog)
  const loading = useSessionStore((s) => s.marketplaceLoading)
  const error = useSessionStore((s) => s.marketplaceError)
  const pluginStates = useSessionStore((s) => s.marketplacePluginStates)
  const search = useSessionStore((s) => s.marketplaceSearch)
  const filter = useSessionStore((s) => s.marketplaceFilter)
  const closeMarketplace = useSessionStore((s) => s.closeMarketplace)
  const setSearch = useSessionStore((s) => s.setMarketplaceSearch)
  const setFilter = useSessionStore((s) => s.setMarketplaceFilter)
  const loadMarketplace = useSessionStore((s) => s.loadMarketplace)
  const buildYourOwn = useSessionStore((s) => s.buildYourOwn)

  const [localSearch, setLocalSearch] = useState(search)

  useEffect(() => {
    setLocalSearch(search)
  }, [search])

  const handleSearchChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value
    setLocalSearch(value)
    setSearch(value)
  }, [setSearch])

  const filters = ['All', 'Ready', 'Needs setup', 'Skills', 'Plugins']

  const filtered = useMemo(() => {
    const query = localSearch.trim().toLowerCase()
    return catalog.filter((plugin) => {
      const haystack = [
        plugin.name,
        plugin.description,
        plugin.author,
        plugin.skillKey,
        plugin.category,
        ...(plugin.tags || []),
        ...(plugin.missingRequirements || []),
      ].join(' ').toLowerCase()

      const matchesSearch = !query || haystack.includes(query)
      const needsSetup = (plugin.missingRequirements?.length || 0) > 0 || plugin.configChecks?.some((check) => check.ok === false)
      const status = pluginStates[plugin.id] || 'not_installed'
      const isPlugin = plugin.id?.startsWith('openclaw-plugin:') || plugin.category === 'Plugin' || plugin.category === 'Channel'
      const isSkill = !isPlugin
      const matchesFilter =
        filter === 'All'
        || (filter === 'Ready' && plugin.eligible && !needsSetup)
        || (filter === 'Needs setup' && (needsSetup || status === 'failed'))
        || (filter === 'Skills' && isSkill)
        || (filter === 'Plugins' && isPlugin)

      return matchesSearch && matchesFilter
    })
  }, [catalog, filter, localSearch, pluginStates])

  const readyCount = catalog.filter((p) => p.eligible).length
  const totalCount = catalog.length

  return (
    <div
      data-clui-ui
      style={{
        height: 470,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '16px 18px 10px',
        borderBottom: `1px solid ${colors.containerBorder}`,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <HeadCircuit size={20} weight="regular" style={{ color: colors.accent }} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: colors.textPrimary }}>
              Skills & Plugins
            </div>
            <div style={{ fontSize: 11, color: colors.textTertiary, marginTop: 2 }}>
              {readyCount} ready of {totalCount} available
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 11, color: colors.textTertiary }}>
            {filtered.length} shown
          </span>
          <button
            onClick={() => loadMarketplace(true)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: colors.textTertiary, padding: 2, display: 'flex', borderRadius: 4 }}
            title="Refresh"
          >
            <ArrowClockwise size={14} />
          </button>
          <button
            onClick={closeMarketplace}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: colors.textTertiary, padding: 2, display: 'flex', borderRadius: 4 }}
            title="Close"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div style={{ padding: '12px 18px 10px', display: 'flex', gap: 8, alignItems: 'center' }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          background: colors.inputPillBg,
          borderRadius: 12,
          padding: '9px 12px',
          border: `1px solid ${colors.containerBorder}`,
          minWidth: 0,
          flex: 1,
        }}>
          <MagnifyingGlass size={13} style={{ color: colors.textTertiary, flexShrink: 0 }} />
          <input
            type="text"
            placeholder="Search skills, plugins, channels..."
            value={localSearch}
            onChange={handleSearchChange}
            style={{
              flex: 1,
              background: 'none',
              border: 'none',
              outline: 'none',
              color: colors.textPrimary,
              fontSize: 12,
              fontFamily: 'inherit',
            }}
          />
        </div>
        <button
          onClick={() => window.openclawUI.openExternal(CLAWHUB_URL)}
          style={{
            flexShrink: 0,
            height: 36,
            padding: '0 12px',
            borderRadius: 9999,
            border: `1px dashed ${colors.accentBorderMedium}`,
            background: colors.accentLight,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            color: colors.accent,
            fontSize: 11,
            fontWeight: 600,
            fontFamily: 'inherit',
            whiteSpace: 'nowrap',
          }}
        >
          <ArrowSquareOut size={12} />
          ClawHub
        </button>
        <button
          onClick={buildYourOwn}
          style={{
            flexShrink: 0,
            height: 36,
            padding: '0 12px',
            borderRadius: 9999,
            border: `1px dashed ${colors.accentBorderMedium}`,
            background: colors.accentLight,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            color: colors.accent,
            fontSize: 11,
            fontWeight: 600,
            fontFamily: 'inherit',
            whiteSpace: 'nowrap',
          }}
        >
          <Compass size={12} />
          Build
        </button>
      </div>

      <div style={{ display: 'flex', gap: 8, padding: '0 18px 12px', overflowX: 'auto', scrollbarWidth: 'none' }}>
        {filters.map((value) => (
          <button
            key={value}
            onClick={() => setFilter(value)}
            style={{
              fontSize: 11,
              fontWeight: 600,
              padding: '6px 11px',
              borderRadius: 999,
              border: `1px solid ${filter === value ? colors.accent : colors.containerBorder}`,
              background: filter === value ? colors.accentLight : 'transparent',
              color: filter === value ? colors.accent : colors.textSecondary,
              cursor: 'pointer',
              fontFamily: 'inherit',
              whiteSpace: 'nowrap',
            }}
          >
            {value}
          </button>
        ))}
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '0 18px 18px', scrollbarWidth: 'thin' }}>
        {loading ? (
          <LoadingState colors={colors} />
        ) : error ? (
          <ErrorState error={error} colors={colors} onRetry={() => loadMarketplace(true)} />
        ) : filtered.length === 0 ? (
          <EmptyState colors={colors} />
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 10,
            }}
          >
            {filtered.map((plugin) => (
              <SkillCard
                key={plugin.id}
                plugin={plugin}
                status={pluginStates[plugin.id] || 'not_installed'}
                colors={colors}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function statusLabel(plugin: CatalogPlugin, status: PluginStatus): string {
  if (status === 'installing') return 'Setting up...'
  if (status === 'failed') return 'Failed'
  if (plugin.installed && plugin.enabled) return 'Ready'
  if (plugin.installed && !plugin.enabled) return 'Disabled'
  if (!plugin.eligible) return 'Needs setup'
  if (plugin.installable) return 'Available'
  return 'Available'
}

function actionLabel(plugin: CatalogPlugin, status: PluginStatus): string {
  if (status === 'installing') return 'Installing...'
  if (status === 'failed') return 'Retry'
  if (plugin.installed && plugin.enabled) return 'Disable'
  if (plugin.installed && !plugin.enabled) return 'Enable'
  const hasMissingBins = plugin.install?.[0]?.bins?.length || 0
  if (hasMissingBins > 0) return 'Install deps'
  if (plugin.installable) return 'Add'
  if (!plugin.eligible) return 'Install deps'
  return 'Add'
}

function StatusIcon({ plugin, status, colors }: {
  plugin: CatalogPlugin
  status: PluginStatus
  colors: ReturnType<typeof useColors>
}) {
  if (status === 'installing') return <SpinnerGap size={12} className="animate-spin" style={{ color: colors.accent }} />
  if (plugin.installed && plugin.enabled) return <CheckCircle size={12} weight="fill" style={{ color: colors.statusSuccess }} />
  if ((plugin.missingRequirements?.length || 0) > 0) return <WarningCircle size={12} weight="fill" style={{ color: colors.statusWarning || '#f59e0b' }} />
  if (plugin.id?.startsWith('openclaw-plugin:')) return <Package size={12} style={{ color: colors.textTertiary }} />
  return null
}

function SkillCard({ plugin, status, colors }: {
  plugin: CatalogPlugin
  status: PluginStatus
  colors: ReturnType<typeof useColors>
}) {
  const installPlugin = useSessionStore((s) => s.installMarketplacePlugin)
  const uninstallPlugin = useSessionStore((s) => s.uninstallMarketplacePlugin)
  const loadMarketplace = useSessionStore((s) => s.loadMarketplace)

  const missingRequirements = plugin.missingRequirements || []
  const actionDisabled = status === 'installing'

  const handlePrimaryAction = async () => {
    if (status === 'installing') return
    if (plugin.installed && plugin.enabled) {
      await uninstallPlugin(plugin)
      return
    }
    if (plugin.installed && !plugin.enabled) {
      if (plugin.id?.startsWith('openclaw-plugin:')) {
        await installPlugin(plugin)
      } else {
        await window.openclawUI.updateSkill(plugin.skillKey, { enabled: true })
        await loadMarketplace(true)
      }
      return
    }
    // Install (handles deps, plugins, and gateway skills)
    await installPlugin(plugin)
  }

  const handleOpenSource = () => {
    if (plugin.homepage) {
      window.openclawUI.openExternal(plugin.homepage)
      return
    }
    if (plugin.source) {
      window.openclawUI.openExternal(plugin.source)
      return
    }
    window.openclawUI.openExternal(CLAWHUB_URL)
  }

  return (
    <div
      style={{
        padding: 12,
        borderRadius: 14,
        border: `1px solid ${colors.containerBorder}`,
        background: colors.surfaceHover,
        minHeight: 170,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: colors.textPrimary, display: 'flex', alignItems: 'center', gap: 5 }}>
            {plugin.name}
            <StatusIcon plugin={plugin} status={status} colors={colors} />
          </div>
          <div style={{ fontSize: 10, color: colors.textTertiary, marginTop: 3 }}>
            {statusLabel(plugin, status)}
          </div>
        </div>
        {plugin.homepage && (
          <button
            onClick={handleOpenSource}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: colors.textTertiary, padding: 2, display: 'flex', flexShrink: 0 }}
            title="Open homepage"
          >
            <ArrowSquareOut size={14} />
          </button>
        )}
      </div>

      <div style={{ fontSize: 11, lineHeight: 1.5, color: colors.textSecondary }}>
        {plugin.description || 'No description provided.'}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        <Tag label={plugin.category || 'General'} colors={colors} emphasis="accent" />
        {(plugin.tags || []).slice(0, 2).map((tag) => (
          <Tag key={tag} label={tag} colors={colors} />
        ))}
      </div>

      {missingRequirements.length > 0 && (
        <div
          style={{
            borderRadius: 10,
            padding: '6px 10px',
            background: colors.surfacePrimary,
            border: `1px solid ${colors.containerBorder}`,
            fontSize: 10,
            color: colors.textTertiary,
            lineHeight: 1.5,
          }}
        >
          {missingRequirements.slice(0, 2).map((req, i) => (
            <div key={i}>{req}</div>
          ))}
          {missingRequirements.length > 2 && (
            <div>+{missingRequirements.length - 2} more</div>
          )}
        </div>
      )}

      <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontSize: 10, color: colors.textTertiary }}>
          {plugin.author ? `by ${plugin.author}` : 'OpenClaw'}
        </div>
        <button
          onClick={() => void handlePrimaryAction()}
          disabled={actionDisabled}
          style={{
            minWidth: 90,
            height: 28,
            borderRadius: 9999,
            border: 'none',
            cursor: actionDisabled ? 'not-allowed' : 'pointer',
            background: plugin.installed && plugin.enabled ? colors.surfacePrimary : colors.accent,
            color: plugin.installed && plugin.enabled ? colors.textPrimary : colors.textOnAccent,
            opacity: actionDisabled ? 0.55 : 1,
            fontSize: 11,
            fontWeight: 600,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 5,
          }}
        >
          {status === 'installing' && <SpinnerGap size={12} className="animate-spin" />}
          {actionLabel(plugin, status)}
        </button>
      </div>
    </div>
  )
}

function Tag({ label, colors, emphasis }: {
  label: string
  colors: ReturnType<typeof useColors>
  emphasis?: 'accent'
}) {
  const accent = emphasis === 'accent'
  return (
    <span
      style={{
        fontSize: 10,
        fontWeight: 600,
        padding: '3px 7px',
        borderRadius: 999,
        background: accent ? colors.accentLight : colors.surfacePrimary,
        color: accent ? colors.accent : colors.textTertiary,
        border: `1px solid ${accent ? colors.accentBorderMedium : colors.containerBorder}`,
      }}
    >
      {label}
    </span>
  )
}

function LoadingState({ colors }: { colors: ReturnType<typeof useColors> }) {
  return (
    <div className="h-full flex items-center justify-center" style={{ color: colors.textTertiary, minHeight: 180 }}>
      <div className="flex items-center gap-2 text-[12px]">
        <SpinnerGap size={14} className="animate-spin" />
        Loading skills & plugins...
      </div>
    </div>
  )
}

function ErrorState({ error, colors, onRetry }: {
  error: string
  colors: ReturnType<typeof useColors>
  onRetry: () => void
}) {
  return (
    <div className="h-full flex flex-col items-center justify-center gap-3" style={{ minHeight: 180 }}>
      <div className="text-[12px] text-center max-w-[320px]" style={{ color: colors.statusError, lineHeight: 1.5 }}>
        {error}
      </div>
      <div className="text-[11px] text-center max-w-[280px]" style={{ color: colors.textTertiary, lineHeight: 1.5 }}>
        Make sure OpenClaw is installed and running. You can install it with: <code style={{ color: colors.accent }}>brew install openclaw</code>
      </div>
      <button
        onClick={onRetry}
        style={{
          height: 32,
          padding: '0 12px',
          borderRadius: 9999,
          border: `1px solid ${colors.containerBorder}`,
          background: colors.surfacePrimary,
          color: colors.textPrimary,
          fontSize: 11,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Retry
      </button>
    </div>
  )
}

function EmptyState({ colors }: { colors: ReturnType<typeof useColors> }) {
  return (
    <div className="h-full flex flex-col items-center justify-center gap-2" style={{ minHeight: 180 }}>
      <HeadCircuit size={18} style={{ color: colors.textTertiary }} />
      <div className="text-[12px]" style={{ color: colors.textPrimary }}>
        No matching skills or plugins
      </div>
      <div className="text-[11px] text-center max-w-[260px]" style={{ color: colors.textTertiary, lineHeight: 1.5 }}>
        Try a different search, or browse the full catalog on ClawHub.
      </div>
    </div>
  )
}
