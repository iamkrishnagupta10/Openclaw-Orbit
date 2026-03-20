import React, { useState, useRef, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { Terminal, CaretDown, Check, ShieldCheck, Lightning } from '@phosphor-icons/react'
import { useSessionStore } from '../stores/sessionStore'
import { usePopoverLayer } from './PopoverLayer'
import { useColors } from '../theme'

function formatSessionKey(sessionKey: string | null): string {
  if (!sessionKey) return 'pending'
  if (sessionKey.startsWith('overlay-')) return sessionKey.replace('overlay-', '')
  return sessionKey.length > 14 ? `${sessionKey.slice(0, 14)}...` : sessionKey
}

function formatGatewayDetail(url: string | null): string {
  if (!url) return 'Connected'
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

function isLocalGateway(url: string | null): boolean {
  if (!url) return true
  return url.includes('127.0.0.1') || url.includes('localhost')
}

function describeModel(label: string, id?: string | null): string {
  const haystack = `${label} ${id || ''}`.toLowerCase()
  if (haystack.includes('opus') || haystack.includes('pro')) return 'Best quality'
  if (haystack.includes('sonnet')) return 'Balanced quality and speed'
  if (haystack.includes('mini') || haystack.includes('flash') || haystack.includes('fast')) return 'Fastest replies'
  if (haystack.includes('gpt-5.4')) return 'Current OpenAI default'
  return 'Ready to use'
}

function connectionCopy(tab: NonNullable<ReturnType<typeof getActiveTab>>) {
  if (tab.connectionState === 'connected') {
    return {
      label: 'Ready',
      detail: isLocalGateway(tab.gatewayUrl) ? 'This Mac' : formatGatewayDetail(tab.gatewayUrl),
      color: 'statusComplete' as const,
    }
  }
  if (tab.connectionState === 'degraded') {
    return {
      label: 'Limited mode',
      detail: tab.degradedReason || 'Orbit is using a fallback mode',
      color: 'statusError' as const,
    }
  }
  if (tab.connectionState === 'connecting') {
    return {
      label: 'Connecting',
      detail: 'Preparing OpenClaw',
      color: 'statusRunning' as const,
    }
  }
  return {
    label: 'Needs setup',
    detail: 'OpenClaw is not ready yet',
    color: 'statusIdle' as const,
  }
}

function getActiveTab(state: ReturnType<typeof useSessionStore.getState>) {
  return state.tabs.find((tab) => tab.id === state.activeTabId) || null
}

function ModelPicker() {
  const tab = useSessionStore(getActiveTab)
  const patchActiveSession = useSessionStore((s) => s.patchActiveSession)
  const popoverLayer = usePopoverLayer()
  const colors = useColors()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ bottom: 0, left: 0 })

  const updatePos = useCallback(() => {
    if (!triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    setPos({
      bottom: window.innerHeight - rect.top + 6,
      left: rect.left,
    })
  }, [])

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

  if (!tab) return null

  const models = tab.availableModels || []
  const activeModel = models.find((model) => model.id === tab.sessionModel)
  const activeLabel = activeModel?.label || tab.sessionModel || 'Auto'

  return (
    <>
      <button
        ref={triggerRef}
        onClick={() => {
          if (!open) updatePos()
          setOpen((current) => !current)
        }}
        className="flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] transition-colors"
        style={{ color: colors.textTertiary }}
        title="Choose the AI model"
      >
        {tab.sessionModel == null ? 'Auto model' : activeLabel}
        <CaretDown size={10} style={{ opacity: 0.65 }} />
      </button>

      {popoverLayer && open && createPortal(
        <motion.div
          ref={popoverRef}
          data-clui-ui
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 4 }}
          transition={{ duration: 0.12 }}
          className="rounded-xl"
          style={{
            position: 'fixed',
            bottom: pos.bottom,
            left: pos.left,
            width: 220,
            pointerEvents: 'auto',
            background: colors.popoverBg,
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            boxShadow: colors.popoverShadow,
            border: `1px solid ${colors.popoverBorder}`,
          }}
        >
          <div className="py-1">
            <button
              onClick={() => {
                void patchActiveSession({ model: null })
                setOpen(false)
              }}
              className="w-full flex items-center justify-between px-3 py-1.5 text-[11px]"
              style={{
                color: tab.sessionModel == null ? colors.textPrimary : colors.textSecondary,
                fontWeight: tab.sessionModel == null ? 600 : 400,
              }}
            >
              <span>
                Auto
                <span style={{ display: 'block', fontSize: 10, color: colors.textTertiary, fontWeight: 400 }}>
                  Orbit picks the best available model
                </span>
              </span>
              {tab.sessionModel == null && <Check size={12} style={{ color: colors.accent }} />}
            </button>

            {models.map((model) => {
              const selected = model.id === tab.sessionModel
              return (
                <button
                  key={model.id}
                  onClick={() => {
                    void patchActiveSession({ model: model.id })
                    setOpen(false)
                  }}
                  className="w-full flex items-center justify-between px-3 py-1.5 text-[11px]"
                  style={{
                    color: selected ? colors.textPrimary : colors.textSecondary,
                    fontWeight: selected ? 600 : 400,
                  }}
                >
                  <span className="truncate" style={{ display: 'block' }}>
                    <span>{model.label}</span>
                    <span style={{ display: 'block', fontSize: 10, color: colors.textTertiary, fontWeight: 400 }}>
                      {describeModel(model.label, model.id)}
                    </span>
                  </span>
                  {selected && <Check size={12} style={{ color: colors.accent }} />}
                </button>
              )
            })}

            {models.length === 0 && (
              <div className="px-3 py-2 text-[11px]" style={{ color: colors.textTertiary }}>
                Models will appear after Orbit finishes connecting.
              </div>
            )}
          </div>
        </motion.div>,
        popoverLayer,
      )}
    </>
  )
}

function PermissionModePicker() {
  const permissionMode = useSessionStore((s) => s.permissionMode)
  const setPermissionMode = useSessionStore((s) => s.setPermissionMode)
  const popoverLayer = usePopoverLayer()
  const colors = useColors()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ bottom: 0, left: 0 })

  const updatePos = useCallback(() => {
    if (!triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    setPos({
      bottom: window.innerHeight - rect.top + 6,
      left: rect.left,
    })
  }, [])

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

  const isAuto = permissionMode === 'auto'

  return (
    <>
      <button
        ref={triggerRef}
        onClick={() => {
          if (!open) updatePos()
          setOpen((current) => !current)
        }}
        className="flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px]"
        style={{ color: colors.textTertiary }}
        title="Approval mode"
      >
        <ShieldCheck size={11} weight={isAuto ? 'fill' : 'regular'} />
        {isAuto ? 'Auto' : 'Ask'}
        <CaretDown size={10} style={{ opacity: 0.65 }} />
      </button>

      {popoverLayer && open && createPortal(
        <motion.div
          ref={popoverRef}
          data-clui-ui
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 4 }}
          transition={{ duration: 0.12 }}
          className="rounded-xl"
          style={{
            position: 'fixed',
            bottom: pos.bottom,
            left: pos.left,
            width: 180,
            pointerEvents: 'auto',
            background: colors.popoverBg,
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            boxShadow: colors.popoverShadow,
            border: `1px solid ${colors.popoverBorder}`,
          }}
        >
          <div className="py-1">
            {(['ask', 'auto'] as const).map((mode) => {
              const selected = permissionMode === mode
              return (
                <button
                  key={mode}
                  onClick={() => {
                    setPermissionMode(mode)
                    setOpen(false)
                  }}
                  className="w-full flex items-center justify-between px-3 py-1.5 text-[11px]"
                  style={{
                    color: selected ? colors.textPrimary : colors.textSecondary,
                    fontWeight: selected ? 600 : 400,
                  }}
                >
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck size={12} weight={mode === 'auto' ? 'fill' : 'regular'} />
                    {mode === 'auto' ? 'Auto approve' : 'Ask every time'}
                  </span>
                  {selected && <Check size={12} style={{ color: colors.accent }} />}
                </button>
              )
            })}
          </div>
        </motion.div>,
        popoverLayer,
      )}
    </>
  )
}

export function StatusBar() {
  const tab = useSessionStore(getActiveTab)
  const patchActiveSession = useSessionStore((s) => s.patchActiveSession)
  const colors = useColors()

  if (!tab) return null

  const connection = connectionCopy(tab)

  return (
    <div className="flex items-center justify-between px-4 py-1.5" style={{ minHeight: 28 }}>
      <div className="flex items-center gap-2 text-[11px] min-w-0" style={{ color: colors.textTertiary }}>
        <div
          className="flex items-center gap-1.5 rounded-full px-2 py-0.5 min-w-0"
          style={{ background: colors.surfaceHover, maxWidth: 200 }}
          title={connection.detail}
        >
          <span
            className="w-[6px] h-[6px] rounded-full flex-shrink-0"
            style={{ background: colors[connection.color] }}
          />
          <span className="truncate">{connection.label}</span>
        </div>

        <span className="truncate" title={connection.detail}>
          {connection.detail}
        </span>
      </div>

      <div className="flex items-center gap-1.5 flex-shrink-0">
        <ModelPicker />

        <button
          onClick={() => void patchActiveSession({ deliverEnabled: !tab.deliverEnabled })}
          className="flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px]"
          style={{ color: tab.deliverEnabled ? colors.accent : colors.textTertiary }}
          title="Ask Orbit for more polished final answers"
        >
          <Lightning size={11} weight={tab.deliverEnabled ? 'fill' : 'regular'} />
          {tab.deliverEnabled ? 'Polished replies' : 'Standard replies'}
        </button>

        <PermissionModePicker />

        <button
          onClick={() => window.openclawUI.openInTerminal(tab.sessionKey, tab.workingDirectory)}
          className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]"
          style={{ color: colors.textTertiary }}
          title="Open this conversation in Terminal"
        >
          Open in Terminal
          <Terminal size={11} />
        </button>
      </div>
    </div>
  )
}
