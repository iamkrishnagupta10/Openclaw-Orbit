import React, { useEffect } from 'react'
import { motion } from 'framer-motion'
import { useSessionStore } from '../stores/sessionStore'
import { useColors } from '../theme'
import { MacSetupFlow } from './MacSetupFlow'

export function WelcomeScreen() {
  const staticInfo = useSessionStore((s) => s.staticInfo)
  const dismissWelcome = useSessionStore((s) => s.dismissWelcome)
  const colors = useColors()

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      dismissWelcome()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [dismissWelcome])

  if (!staticInfo) return null

  return (
    <motion.div
      data-clui-ui
      initial={{ opacity: 0, y: 18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.35, ease: [0.2, 0.9, 0.2, 1] }}
      style={{
        width: 'min(980px, calc(100vw - 32px))',
        height: 'min(680px, calc(100vh - 48px))',
        zIndex: 40,
      }}
    >
      <MacSetupFlow />
    </motion.div>
  )
}
