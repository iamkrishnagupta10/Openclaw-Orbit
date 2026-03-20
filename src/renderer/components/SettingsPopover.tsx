import React, { useState, useRef, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { DotsThree, Bell, ArrowsOutSimple, Moon, Terminal } from '@phosphor-icons/react'
import { useThemeStore } from '../theme'
import { useSessionStore } from '../stores/sessionStore'
import { usePopoverLayer } from './PopoverLayer'
import { useColors } from '../theme'
import type { GatewayConnectionSettings } from '../../shared/types'

function RowToggle({
  checked,
  onChange,
  colors,
  label,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  colors: ReturnType<typeof useColors>
  label: string
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={checked}
      onClick={() => onChange(!checked)}
      className="relative w-9 h-5 rounded-full transition-colors"
      style={{
        background: checked ? colors.accent : colors.surfaceSecondary,
        border: `1px solid ${checked ? colors.accent : colors.containerBorder}`,
      }}
    >
      <span
        className="absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full transition-all"
        style={{
          left: checked ? 18 : 2,
          background: '#fff',
        }}
      />
    </button>
  )
}

const DEFAULT_SETTINGS: GatewayConnectionSettings = {
  gatewayUrl: 'ws://127.0.0.1:18789',
  backendMode: 'auto',
  token: '',
  password: '',
}

export function SettingsPopover() {
  const soundEnabled = useThemeStore((s) => s.soundEnabled)
  const setSoundEnabled = useThemeStore((s) => s.setSoundEnabled)
  const themeMode = useThemeStore((s) => s.themeMode)
  const setThemeMode = useThemeStore((s) => s.setThemeMode)
  const expandedUI = useThemeStore((s) => s.expandedUI)
  const setExpandedUI = useThemeStore((s) => s.setExpandedUI)
  const isExpanded = useSessionStore((s) => s.isExpanded)
  const activeTab = useSessionStore((s) => s.tabs.find((tab) => tab.id === s.activeTabId))
  const connectionSettings = useSessionStore((s) => s.connectionSettings)
  const loadConnectionSettings = useSessionStore((s) => s.loadConnectionSettings)
  const saveConnectionSettings = useSessionStore((s) => s.saveConnectionSettings)
  const setWelcomeOpen = useSessionStore((s) => s.setWelcomeOpen)
  const popoverLayer = usePopoverLayer()
  const colors = useColors()

  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<GatewayConnectionSettings>(DEFAULT_SETTINGS)
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [showConnectionDetails, setShowConnectionDetails] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ right: number; top?: number; bottom?: number; maxHeight?: number }>({ right: 0 })

  const updatePos = useCallback(() => {
    if (!triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    const gap = 6
    const margin = 8
    const right = window.innerWidth - rect.right

    if (isExpanded) {
      const top = rect.bottom + gap
      setPos({
        top,
        right,
        maxHeight: Math.max(140, window.innerHeight - top - margin),
      })
      return
    }

    setPos({
      bottom: window.innerHeight - rect.top + gap,
      right,
      maxHeight: undefined,
    })
  }, [isExpanded])

  useEffect(() => {
    if (!open) return
    void loadConnectionSettings()
  }, [open, loadConnectionSettings])

  useEffect(() => {
    if (!open) return
    setDraft({
      ...DEFAULT_SETTINGS,
      ...(connectionSettings || {}),
      password: '',
    })
  }, [open, connectionSettings])

  useEffect(() => {
    if (!open) return
    const handler = (event: MouseEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target)) return
      if (popoverRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  useEffect(() => {
    if (!open) return
    let raf = 0
    const tick = () => {
      updatePos()
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      if (raf) cancelAnimationFrame(raf)
    }
  }, [open, updatePos])

  const handleSave = async () => {
    setSaving(true)
    setSaveMessage(null)
    try {
      await saveConnectionSettings({
        ...draft,
        gatewayUrl: draft.gatewayUrl.trim() || DEFAULT_SETTINGS.gatewayUrl,
        token: draft.token?.trim() || undefined,
        password: draft.password?.trim() || undefined,
      })
      setSaveMessage('Saved and reconnecting...')
    } catch (error) {
      setSaveMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  const connectionSummary = activeTab?.connectionState === 'connected'
    ? 'OpenClaw is connected and ready.'
    : activeTab?.connectionState === 'connecting'
      ? 'Orbit is still connecting to OpenClaw.'
      : activeTab?.connectionState === 'degraded'
        ? 'Orbit is using a fallback mode right now.'
        : 'Orbit still needs a working OpenClaw connection.'

  return (
    <>
      <button
        ref={triggerRef}
        onClick={() => {
          if (!open) updatePos()
          setOpen((current) => !current)
        }}
        className="flex-shrink-0 w-6 h-6 flex items-center justify-center rounded-full transition-colors"
        style={{ color: colors.textTertiary }}
        title="Settings"
      >
        <DotsThree size={16} weight="bold" />
      </button>

      {popoverLayer && open && createPortal(
        <motion.div
          ref={popoverRef}
          data-clui-ui
          initial={{ opacity: 0, y: isExpanded ? -4 : 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: isExpanded ? -4 : 4 }}
          transition={{ duration: 0.12 }}
          className="rounded-xl"
          style={{
            position: 'fixed',
            ...(pos.top != null ? { top: pos.top } : {}),
            ...(pos.bottom != null ? { bottom: pos.bottom } : {}),
            right: pos.right,
            width: 280,
            pointerEvents: 'auto',
            background: colors.popoverBg,
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            boxShadow: colors.popoverShadow,
            border: `1px solid ${colors.popoverBorder}`,
            ...(pos.maxHeight != null ? { maxHeight: pos.maxHeight, overflowY: 'auto' as const } : {}),
          }}
        >
          <div className="p-3 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <ArrowsOutSimple size={14} style={{ color: colors.textTertiary }} />
                <div className="text-[12px] font-medium" style={{ color: colors.textPrimary }}>
                  Full width
                </div>
              </div>
              <RowToggle checked={expandedUI} onChange={setExpandedUI} colors={colors} label="Toggle full width panel" />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Bell size={14} style={{ color: colors.textTertiary }} />
                <div className="text-[12px] font-medium" style={{ color: colors.textPrimary }}>
                  Notification sound
                </div>
              </div>
              <RowToggle checked={soundEnabled} onChange={setSoundEnabled} colors={colors} label="Toggle notification sound" />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Moon size={14} style={{ color: colors.textTertiary }} />
                <div className="text-[12px] font-medium" style={{ color: colors.textPrimary }}>
                  Dark theme
                </div>
              </div>
              <RowToggle checked={themeMode === 'dark'} onChange={(next) => setThemeMode(next ? 'dark' : 'light')} colors={colors} label="Toggle dark theme" />
            </div>

            <div style={{ height: 1, background: colors.popoverBorder }} />

            <div>
              <div className="flex items-center gap-2 mb-2">
                <Terminal size={14} style={{ color: colors.textTertiary }} />
                <div className="text-[12px] font-medium" style={{ color: colors.textPrimary }}>
                  Connection
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="text-[12px]" style={{ color: colors.textPrimary }}>
                  {connectionSummary}
                </div>
                <div className="text-[10px]" style={{ color: colors.textTertiary, lineHeight: 1.5 }}>
                  Most people do not need to change anything here. If Orbit cannot connect, reopen Easy Setup first.
                </div>
                <button
                  onClick={() => setShowConnectionDetails((current) => !current)}
                  className="rounded-lg px-3 py-2 text-left"
                  style={{
                    background: colors.surfacePrimary,
                    color: colors.textPrimary,
                    border: `1px solid ${colors.containerBorder}`,
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  {showConnectionDetails ? 'Hide advanced connection details' : 'Show advanced connection details'}
                </button>

                {showConnectionDetails && (
                  <div className="flex flex-col gap-2">
                    <label className="text-[10px] uppercase tracking-[0.08em]" style={{ color: colors.textTertiary }}>
                      Connection mode
                    </label>
                    <select
                      value={draft.backendMode}
                      onChange={(event) => setDraft((current) => ({ ...current, backendMode: event.target.value as GatewayConnectionSettings['backendMode'] }))}
                      className="w-full rounded-lg px-3 py-2 text-[12px] outline-none"
                      style={{
                        background: colors.surfacePrimary,
                        color: colors.textPrimary,
                        border: `1px solid ${colors.containerBorder}`,
                      }}
                    >
                      <option value="auto">Automatic</option>
                      <option value="gateway-only">Gateway only</option>
                      <option value="cli-only">CLI only</option>
                    </select>

                    <label className="text-[10px] uppercase tracking-[0.08em]" style={{ color: colors.textTertiary }}>
                      OpenClaw address
                    </label>
                    <input
                      value={draft.gatewayUrl}
                      onChange={(event) => setDraft((current) => ({ ...current, gatewayUrl: event.target.value }))}
                      className="w-full rounded-lg px-3 py-2 text-[12px] outline-none"
                      placeholder="ws://127.0.0.1:18789"
                      style={{
                        background: colors.surfacePrimary,
                        color: colors.textPrimary,
                        border: `1px solid ${colors.containerBorder}`,
                      }}
                    />

                    <label className="text-[10px] uppercase tracking-[0.08em]" style={{ color: colors.textTertiary }}>
                      Access token
                    </label>
                    <input
                      value={draft.token || ''}
                      onChange={(event) => setDraft((current) => ({ ...current, token: event.target.value }))}
                      className="w-full rounded-lg px-3 py-2 text-[12px] outline-none"
                      placeholder="Stored securely when available"
                      style={{
                        background: colors.surfacePrimary,
                        color: colors.textPrimary,
                        border: `1px solid ${colors.containerBorder}`,
                      }}
                    />

                    <label className="text-[10px] uppercase tracking-[0.08em]" style={{ color: colors.textTertiary }}>
                      Password
                    </label>
                    <input
                      type="password"
                      value={draft.password || ''}
                      onChange={(event) => setDraft((current) => ({ ...current, password: event.target.value }))}
                      className="w-full rounded-lg px-3 py-2 text-[12px] outline-none"
                      placeholder="Current session only"
                      style={{
                        background: colors.surfacePrimary,
                        color: colors.textPrimary,
                        border: `1px solid ${colors.containerBorder}`,
                      }}
                    />

                    {connectionSettings?.deviceId && (
                      <div className="text-[10px]" style={{ color: colors.textTertiary }}>
                        Device ID: <span style={{ color: colors.textSecondary }}>{connectionSettings.deviceId}</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 mt-1">
                      <div className="text-[10px]" style={{ color: colors.textTertiary, lineHeight: 1.5 }}>
                        Saved tokens stay local. Passwords are kept only for the current session.
                      </div>
                      <button
                        onClick={() => void handleSave()}
                        disabled={saving}
                        className="rounded-full px-3 py-1.5 text-[11px] font-medium"
                        style={{
                          background: colors.accent,
                          color: colors.textOnAccent,
                          opacity: saving ? 0.7 : 1,
                        }}
                      >
                        {saving ? 'Saving...' : 'Save'}
                      </button>
                    </div>

                    {saveMessage && (
                      <div className="text-[10px]" style={{ color: saveMessage.startsWith('Saved') ? colors.statusComplete : colors.statusError }}>
                        {saveMessage}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div style={{ height: 1, background: colors.popoverBorder }} />

            <button
              onClick={() => {
                setWelcomeOpen(true)
                setOpen(false)
              }}
              className="w-full rounded-lg px-3 py-2 text-left"
              style={{
                background: colors.surfacePrimary,
                color: colors.textPrimary,
                border: `1px solid ${colors.containerBorder}`,
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              Reopen Easy Setup
            </button>
          </div>
        </motion.div>,
        popoverLayer,
      )}
    </>
  )
}
