import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { api } from '../lib/api'

// Friendly note when the server is slow to answer (a free hosted backend "sleeps" when idle).
export default function WakeNotice() {
  const [slow, setSlow] = useState(0)
  const [secs, setSecs] = useState(0)
  useEffect(() => {
    const on = (e) => setSlow(e.detail)
    window.addEventListener('mediscan:slow', on)
    api.warm().catch(() => {})
    return () => window.removeEventListener('mediscan:slow', on)
  }, [])
  useEffect(() => {
    if (!slow) { setSecs(0); return }
    const id = setInterval(() => setSecs((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [slow])

  return (
    <AnimatePresence>
      {slow > 0 && (
        <motion.div
          className="wake"
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          transition={{ duration: 0.3 }}
        >
          <span className="wake-spin" aria-hidden="true" />
          <div>
            <strong>Waking up the server…</strong>
            <span>{secs < 20 ? 'The first request after a break can take a little longer.' : 'Almost there, thanks for waiting.'}</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
