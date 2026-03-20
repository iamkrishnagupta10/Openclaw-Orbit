import React, { useState, useRef, useCallback, useEffect, useLayoutEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Microphone, ArrowUp, SpinnerGap, X, Check } from '@phosphor-icons/react'
import { useSessionStore } from '../stores/sessionStore'
import { AttachmentChips } from './AttachmentChips'
import { SlashCommandMenu, SLASH_COMMANDS, getFilteredCommandsWithExtras, type SlashCommand } from './SlashCommandMenu'
import { loadOrbitOnboardingProfile } from '../onboardingProfile'
import { useColors } from '../theme'

const INPUT_MIN_HEIGHT = 20
const INPUT_MAX_HEIGHT = 140
const MULTILINE_ENTER_HEIGHT = 52
const MULTILINE_EXIT_HEIGHT = 50
const INLINE_CONTROLS_RESERVED_WIDTH = 104

type VoiceState = 'idle' | 'recording' | 'transcribing'

export function InputBar() {
  const [input, setInput] = useState('')
  const [voiceState, setVoiceState] = useState<VoiceState>('idle')
  const [voiceError, setVoiceError] = useState<string | null>(null)
  const [slashFilter, setSlashFilter] = useState<string | null>(null)
  const [slashIndex, setSlashIndex] = useState(0)
  const [isMultiLine, setIsMultiLine] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<HTMLTextAreaElement | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const cancelledRef = useRef(false)

  const sendMessage = useSessionStore((s) => s.sendMessage)
  const clearTab = useSessionStore((s) => s.clearTab)
  const addSystemMessage = useSessionStore((s) => s.addSystemMessage)
  const addAttachments = useSessionStore((s) => s.addAttachments)
  const removeAttachment = useSessionStore((s) => s.removeAttachment)
  const patchActiveSession = useSessionStore((s) => s.patchActiveSession)
  const staticInfo = useSessionStore((s) => s.staticInfo)
  const activeTabId = useSessionStore((s) => s.activeTabId)
  const tab = useSessionStore((s) => s.tabs.find((t) => t.id === s.activeTabId))
  const colors = useColors()
  const profile = useMemo(() => loadOrbitOnboardingProfile(), [])

  const isBusy = tab?.status === 'running' || tab?.status === 'connecting'
  const isConnecting = tab?.status === 'connecting'
  const attachments = tab?.attachments || []
  const hasContent = input.trim().length > 0 || attachments.length > 0
  const canSend = !!tab && !isConnecting && hasContent
  const showSlashMenu = slashFilter !== null && !isConnecting
  const skillCommands: SlashCommand[] = (tab?.sessionSkills || []).map((skill) => ({
    command: `/${skill}`,
    description: `Run skill: ${skill}`,
    icon: <span className="text-[11px]">✦</span>,
  }))

  useEffect(() => {
    textareaRef.current?.focus()
  }, [activeTabId])

  useEffect(() => {
    const unsub = window.openclawUI.onWindowShown(() => {
      textareaRef.current?.focus()
    })
    return unsub
  }, [])

  const measureInlineHeight = useCallback((value: string): number => {
    if (typeof document === 'undefined') return 0
    if (!measureRef.current) {
      const measure = document.createElement('textarea')
      measure.setAttribute('aria-hidden', 'true')
      measure.tabIndex = -1
      measure.style.position = 'absolute'
      measure.style.top = '-99999px'
      measure.style.left = '0'
      measure.style.height = '0'
      measure.style.minHeight = '0'
      measure.style.overflow = 'hidden'
      measure.style.visibility = 'hidden'
      measure.style.pointerEvents = 'none'
      measure.style.zIndex = '-1'
      measure.style.resize = 'none'
      measure.style.border = '0'
      measure.style.outline = '0'
      measure.style.boxSizing = 'border-box'
      document.body.appendChild(measure)
      measureRef.current = measure
    }

    const measure = measureRef.current
    const hostWidth = wrapperRef.current?.clientWidth ?? 0
    const inlineWidth = Math.max(120, hostWidth - INLINE_CONTROLS_RESERVED_WIDTH)
    measure.style.width = `${inlineWidth}px`
    measure.style.fontSize = '14px'
    measure.style.lineHeight = '20px'
    measure.style.paddingTop = '15px'
    measure.style.paddingBottom = '15px'
    measure.style.paddingLeft = '0'
    measure.style.paddingRight = '0'

    const computed = textareaRef.current ? window.getComputedStyle(textareaRef.current) : null
    if (computed) {
      measure.style.fontFamily = computed.fontFamily
      measure.style.letterSpacing = computed.letterSpacing
      measure.style.fontWeight = computed.fontWeight
    }

    measure.value = value || ' '
    return measure.scrollHeight
  }, [])

  const autoResize = useCallback(() => {
    const element = textareaRef.current
    if (!element) return
    element.style.height = `${INPUT_MIN_HEIGHT}px`
    const naturalHeight = element.scrollHeight
    const clampedHeight = Math.min(naturalHeight, INPUT_MAX_HEIGHT)
    element.style.height = `${clampedHeight}px`
    element.style.overflowY = naturalHeight > INPUT_MAX_HEIGHT ? 'auto' : 'hidden'
    if (naturalHeight <= INPUT_MAX_HEIGHT) {
      element.scrollTop = 0
    }

    const inlineHeight = measureInlineHeight(input)
    setIsMultiLine((current) => {
      if (!current) return inlineHeight > MULTILINE_ENTER_HEIGHT
      return inlineHeight > MULTILINE_EXIT_HEIGHT
    })
  }, [input, measureInlineHeight])

  useLayoutEffect(() => {
    autoResize()
  }, [input, isMultiLine, autoResize])

  useEffect(() => () => {
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop()
    }
    if (measureRef.current) {
      measureRef.current.remove()
      measureRef.current = null
    }
  }, [])

  const updateSlashFilter = useCallback((value: string) => {
    const match = value.match(/^(\/[a-zA-Z-]*)$/)
    if (match) {
      setSlashFilter(match[1])
      setSlashIndex(0)
      return
    }
    setSlashFilter(null)
  }, [])

  const executeCommand = useCallback(async (cmd: SlashCommand) => {
    const availableModels = tab?.availableModels || []

    switch (cmd.command) {
      case '/clear':
        clearTab()
        addSystemMessage('Conversation cleared.')
        return

      case '/model': {
        const current = tab?.sessionModel || null
        const lines = availableModels.length > 0
          ? availableModels.map((model) => {
            const active = model.id === current
            return `  ${active ? '\u25CF' : '\u25CB'} ${model.label} (${model.id})`
          })
          : ['  No models reported by the gateway yet']
        const header = staticInfo?.branding?.productName
          ? `${staticInfo.branding.productName}${staticInfo.version ? ` ${staticInfo.version}` : ''}`
          : staticInfo?.version
            ? `OpenClaw Orbit ${staticInfo.version}`
            : 'OpenClaw Orbit'
        addSystemMessage(`${header}\n\n${lines.join('\n')}\n\nSwitch model: /model <name>`)
        return
      }

      case '/sessions': {
        const sessions = await window.openclawUI.listSessions(tab?.agentId || staticInfo?.defaultAgentId)
        if (sessions.length === 0) {
          addSystemMessage('No recent gateway sessions found for this agent.')
          return
        }
        const lines = sessions.slice(0, 8).map((session) => {
          const label = session.firstMessage || session.slug || session.sessionKey || session.sessionId
          return `  \u25CF ${label}`
        })
        addSystemMessage(`Recent sessions for agent ${tab?.agentId || staticInfo?.defaultAgentId || 'main'}:\n${lines.join('\n')}`)
        return
      }

      case '/skills': {
        const skills = tab?.skills?.length ? tab.skills : await window.openclawUI.listSkills(tab?.agentId)
        if (skills.length === 0) {
          addSystemMessage('No skills reported by the gateway yet.')
          return
        }
        const lines = skills.slice(0, 10).map((skill) => {
          const icon = skill.enabled ? '\u25CF' : skill.installed ? '\u25CB' : '\u25E6'
          const status = skill.enabled ? 'enabled' : skill.installed ? 'installed' : skill.installable ? 'ready' : 'unavailable'
          return `  ${icon} ${skill.name} — ${status}`
        })
        addSystemMessage(`Skills (${skills.length}):\n${lines.join('\n')}`)
        return
      }

      case '/deliver': {
        const next = !tab?.deliverEnabled
        await patchActiveSession({ deliverEnabled: next })
        addSystemMessage(`Deliver mode ${next ? 'enabled' : 'disabled'}.`)
        return
      }

      case '/status': {
        const lines = [
          `Backend: ${tab?.backendMode || 'gateway'} (${tab?.connectionState || 'disconnected'})`,
          `Configured mode: ${tab?.configuredBackendMode || 'auto'}`,
          `Agent: ${tab?.agentId || staticInfo?.defaultAgentId || 'main'}`,
          `Session: ${tab?.sessionKey || 'pending'}`,
          `Model: ${tab?.sessionModel || 'auto'}`,
          `Deliver: ${tab?.deliverEnabled ? 'on' : 'off'}`,
          `Gateway: ${tab?.gatewayUrl || 'ws://127.0.0.1:18789'}`,
        ]
        if (tab?.degradedReason) {
          lines.push(`Note: ${tab.degradedReason}`)
        }
        addSystemMessage(lines.join('\n'))
        return
      }

      case '/stop':
        if (!tab || (tab.status !== 'running' && tab.status !== 'connecting')) {
          addSystemMessage('No active run to stop.')
          return
        }
        await window.openclawUI.stopTab(tab.id)
        addSystemMessage('Stopping current run...')
        return

      case '/help':
        addSystemMessage([
          '/clear — Clear conversation history',
          '/model — Show available models',
          '/model <name> — Set the active model',
          '/sessions — List recent sessions for this agent',
          '/skills — Show current OpenClaw skills',
          '/deliver — Toggle deliver mode',
          '/status — Show backend and session status',
          '/stop — Stop the current run',
          '/help — Show this list',
        ].join('\n'))
    }
  }, [tab, clearTab, addSystemMessage, staticInfo, patchActiveSession])

  const handleSlashSelect = useCallback((cmd: SlashCommand) => {
    const isSkillCommand = !!tab?.sessionSkills?.includes(cmd.command.replace(/^\//, ''))
    if (isSkillCommand) {
      setInput(`${cmd.command} `)
      setSlashFilter(null)
      requestAnimationFrame(() => textareaRef.current?.focus())
      return
    }

    setInput('')
    setSlashFilter(null)
    void executeCommand(cmd)
  }, [executeCommand, tab?.sessionSkills])

  const handleSend = useCallback(() => {
    const prompt = input.trim()
    const availableModels = tab?.availableModels || []

    if (showSlashMenu) {
      const filtered = getFilteredCommandsWithExtras(slashFilter!, skillCommands)
      if (filtered.length > 0) {
        handleSlashSelect(filtered[slashIndex])
        return
      }
    }

    const exactBuiltin = SLASH_COMMANDS.find((command) => command.command === prompt)
    if (exactBuiltin) {
      setInput('')
      setSlashFilter(null)
      void executeCommand(exactBuiltin)
      return
    }

    const modelMatch = prompt.match(/^\/model\s+(.+)$/i)
    if (modelMatch) {
      const query = modelMatch[1].trim().toLowerCase()
      const match = availableModels.find((model) =>
        model.id.toLowerCase().includes(query) || model.label.toLowerCase().includes(query)
      )
      setInput('')
      setSlashFilter(null)
      if (match) {
        void patchActiveSession({ model: match.id })
        addSystemMessage(`Model switched to ${match.label} (${match.id})`)
      } else {
        addSystemMessage(`Unknown model "${modelMatch[1]}".`)
      }
      return
    }

    const deliverMatch = prompt.match(/^\/deliver(?:\s+(on|off))?$/i)
    if (deliverMatch) {
      const next = deliverMatch[1]
        ? deliverMatch[1].toLowerCase() === 'on'
        : !tab?.deliverEnabled
      setInput('')
      setSlashFilter(null)
      void patchActiveSession({ deliverEnabled: next })
      addSystemMessage(`Deliver mode ${next ? 'enabled' : 'disabled'}.`)
      return
    }

    if (!prompt && attachments.length === 0) return
    if (isConnecting) return
    setInput('')
    setSlashFilter(null)
    if (textareaRef.current) {
      textareaRef.current.style.height = `${INPUT_MIN_HEIGHT}px`
    }
    sendMessage(prompt || 'See attached files')
    requestAnimationFrame(() => textareaRef.current?.focus())
  }, [input, tab, attachments.length, isConnecting, showSlashMenu, slashFilter, skillCommands, slashIndex, handleSlashSelect, executeCommand, patchActiveSession, addSystemMessage, sendMessage])

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (showSlashMenu) {
      const filtered = getFilteredCommandsWithExtras(slashFilter!, skillCommands)
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setSlashIndex((index) => (index + 1) % filtered.length)
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setSlashIndex((index) => (index - 1 + filtered.length) % filtered.length)
        return
      }
      if (event.key === 'Tab') {
        event.preventDefault()
        if (filtered.length > 0) handleSlashSelect(filtered[slashIndex])
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        setSlashFilter(null)
        return
      }
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      handleSend()
    }

    if (event.key === 'Escape' && !showSlashMenu) {
      window.openclawUI.hideWindow()
    }
  }

  const handleInputChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = event.target.value
    setInput(value)
    updateSlashFilter(value)
  }

  const handlePaste = useCallback(async (event: React.ClipboardEvent) => {
    const items = event.clipboardData?.items
    if (!items) return

    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        event.preventDefault()
        const blob = item.getAsFile()
        if (!blob) return
        const reader = new FileReader()
        reader.onload = async () => {
          const dataUrl = reader.result as string
          const attachment = await window.openclawUI.pasteImage(dataUrl)
          if (attachment) addAttachments([attachment])
        }
        reader.readAsDataURL(blob)
        return
      }
    }
  }, [addAttachments])

  const stopRecording = useCallback(() => {
    cancelledRef.current = false
    if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop()
  }, [])

  const cancelRecording = useCallback(() => {
    cancelledRef.current = true
    if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop()
  }, [])

  const startRecording = useCallback(async () => {
    setVoiceError(null)
    chunksRef.current = []

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      setVoiceError('Microphone permission denied.')
      return
    }

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm'
    const recorder = new MediaRecorder(stream, { mimeType })
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data)
    }
    recorder.onstop = async () => {
      stream.getTracks().forEach((track) => track.stop())
      if (cancelledRef.current) {
        cancelledRef.current = false
        setVoiceState('idle')
        return
      }
      if (chunksRef.current.length === 0) {
        setVoiceState('idle')
        return
      }
      setVoiceState('transcribing')
      try {
        const blob = new Blob(chunksRef.current, { type: mimeType })
        const wavBase64 = await blobToWavBase64(blob)
        const result = await window.openclawUI.transcribeAudio(wavBase64)
        if (result.error) setVoiceError(result.error)
        else if (result.transcript) setInput((current) => (current ? `${current} ${result.transcript}` : result.transcript || ''))
      } catch (error: any) {
        setVoiceError(`Voice failed: ${error.message}`)
      } finally {
        setVoiceState('idle')
      }
    }
    recorder.onerror = () => {
      stream.getTracks().forEach((track) => track.stop())
      setVoiceError('Recording failed.')
      setVoiceState('idle')
    }

    mediaRecorderRef.current = recorder
    setVoiceState('recording')
    recorder.start()
  }, [])

  const handleVoiceToggle = useCallback(() => {
    if (voiceState === 'recording') stopRecording()
    else if (voiceState === 'idle') void startRecording()
  }, [voiceState, startRecording, stopRecording])

  const placeholder = isConnecting
    ? 'Getting OpenClaw ready...'
    : voiceState === 'recording'
      ? 'Recording... ✓ to confirm, ✕ to cancel'
      : voiceState === 'transcribing'
        ? 'Transcribing...'
        : isBusy
          ? 'Type another message and Orbit will send it next...'
          : profile?.agentName
            ? `Ask ${profile.agentName} a question, paste text, or attach files...`
            : 'Ask a question, paste text, or attach files...'

  return (
    <div ref={wrapperRef} data-clui-ui className="flex flex-col w-full relative">
      <AnimatePresence>
        {showSlashMenu && (
          <SlashCommandMenu
            filter={slashFilter!}
            selectedIndex={slashIndex}
            onSelect={handleSlashSelect}
            anchorRect={wrapperRef.current?.getBoundingClientRect() ?? null}
            extraCommands={skillCommands}
          />
        )}
      </AnimatePresence>

      {attachments.length > 0 && (
        <div style={{ paddingTop: 6, marginLeft: -6 }}>
          <AttachmentChips attachments={attachments} onRemove={removeAttachment} />
        </div>
      )}

      <div className="w-full" style={{ minHeight: 50 }}>
        {isMultiLine ? (
          <div className="w-full">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={placeholder}
              rows={1}
              className="w-full bg-transparent resize-none"
              style={{
                fontSize: 14,
                lineHeight: '20px',
                color: colors.textPrimary,
                minHeight: 20,
                maxHeight: INPUT_MAX_HEIGHT,
                paddingTop: 11,
                paddingBottom: 2,
              }}
            />

            <div className="flex items-center justify-end gap-1" style={{ marginTop: 0, paddingBottom: 4 }}>
              <VoiceButtons
                voiceState={voiceState}
                isConnecting={isConnecting}
                colors={colors}
                onToggle={handleVoiceToggle}
                onCancel={cancelRecording}
                onStop={stopRecording}
              />
              <AnimatePresence>
                {canSend && voiceState !== 'recording' && (
                  <motion.div key="send" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ duration: 0.1 }}>
                    <button
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={handleSend}
                      className="w-9 h-9 rounded-full flex items-center justify-center transition-colors"
                      style={{ background: colors.sendBg, color: colors.textOnAccent }}
                      title={isBusy ? 'Queue message' : 'Send (Enter)'}
                    >
                      <ArrowUp size={16} weight="bold" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        ) : (
          <div className="flex items-center w-full" style={{ minHeight: 50 }}>
            <textarea
              ref={textareaRef}
              value={input}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={placeholder}
              rows={1}
              className="flex-1 bg-transparent resize-none"
              style={{
                fontSize: 14,
                lineHeight: '20px',
                color: colors.textPrimary,
                minHeight: 20,
                maxHeight: INPUT_MAX_HEIGHT,
                paddingTop: 15,
                paddingBottom: 15,
              }}
            />

            <div className="flex items-center gap-1 shrink-0 ml-2">
              <VoiceButtons
                voiceState={voiceState}
                isConnecting={isConnecting}
                colors={colors}
                onToggle={handleVoiceToggle}
                onCancel={cancelRecording}
                onStop={stopRecording}
              />
              <AnimatePresence>
                {canSend && voiceState !== 'recording' && (
                  <motion.div key="send" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ duration: 0.1 }}>
                    <button
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={handleSend}
                      className="w-9 h-9 rounded-full flex items-center justify-center transition-colors"
                      style={{ background: colors.sendBg, color: colors.textOnAccent }}
                      title={isBusy ? 'Queue message' : 'Send (Enter)'}
                    >
                      <ArrowUp size={16} weight="bold" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        )}
      </div>

      {voiceError && (
        <div className="px-1 pb-2 text-[11px]" style={{ color: colors.statusError }}>
          {voiceError}
        </div>
      )}
    </div>
  )
}

function VoiceButtons({ voiceState, isConnecting, colors, onToggle, onCancel, onStop }: {
  voiceState: VoiceState
  isConnecting: boolean
  colors: ReturnType<typeof useColors>
  onToggle: () => void
  onCancel: () => void
  onStop: () => void
}) {
  return (
    <AnimatePresence mode="wait">
      {voiceState === 'recording' ? (
        <motion.div
          key="voice-controls"
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.8 }}
          transition={{ duration: 0.12 }}
          className="flex items-center gap-1"
        >
          <button
            onMouseDown={(event) => event.preventDefault()}
            onClick={onCancel}
            className="w-9 h-9 rounded-full flex items-center justify-center transition-colors"
            style={{ background: colors.surfaceHover, color: colors.textTertiary }}
            title="Cancel recording"
          >
            <X size={15} weight="bold" />
          </button>
          <button
            onMouseDown={(event) => event.preventDefault()}
            onClick={onStop}
            className="w-9 h-9 rounded-full flex items-center justify-center transition-colors"
            style={{ background: colors.accent, color: colors.textOnAccent }}
            title="Confirm recording"
          >
            <Check size={15} weight="bold" />
          </button>
        </motion.div>
      ) : voiceState === 'transcribing' ? (
        <motion.div key="transcribing" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ duration: 0.1 }}>
          <button
            disabled
            className="w-9 h-9 rounded-full flex items-center justify-center"
            style={{ background: colors.micBg, color: colors.micColor }}
          >
            <SpinnerGap size={16} className="animate-spin" />
          </button>
        </motion.div>
      ) : (
        <motion.div key="mic" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ duration: 0.1 }}>
          <button
            onMouseDown={(event) => event.preventDefault()}
            onClick={onToggle}
            disabled={isConnecting}
            className="w-9 h-9 rounded-full flex items-center justify-center transition-colors"
            style={{
              background: colors.micBg,
              color: isConnecting ? colors.micDisabled : colors.micColor,
            }}
            title="Voice input"
          >
            <Microphone size={16} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

async function blobToWavBase64(blob: Blob): Promise<string> {
  const arrayBuffer = await blob.arrayBuffer()
  const audioCtx = new AudioContext({ sampleRate: 16000 })
  const decoded = await audioCtx.decodeAudioData(arrayBuffer)
  audioCtx.close()
  const samples = decoded.getChannelData(0)
  const wavBuffer = encodeWav(samples, 16000)
  return bufferToBase64(wavBuffer)
}

function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const numSamples = samples.length
  const buffer = new ArrayBuffer(44 + numSamples * 2)
  const view = new DataView(buffer)
  writeString(view, 0, 'RIFF')
  view.setUint32(4, 36 + numSamples * 2, true)
  writeString(view, 8, 'WAVE')
  writeString(view, 12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeString(view, 36, 'data')
  view.setUint32(40, numSamples * 2, true)
  let offset = 44
  for (let index = 0; index < numSamples; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index]))
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true)
    offset += 2
  }
  return buffer
}

function writeString(view: DataView, offset: number, str: string) {
  for (let index = 0; index < str.length; index += 1) {
    view.setUint8(offset + index, str.charCodeAt(index))
  }
}

function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index])
  return btoa(binary)
}
