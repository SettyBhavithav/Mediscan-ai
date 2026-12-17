import { animate, motion, useInView, useMotionValue, useSpring } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'

export const EASE = [0.22, 1, 0.36, 1]

/** Each line slides up from behind a mask. Pass an array of strings or nodes. */
export function RevealLines({ lines, className = '', delay = 0, as: Tag = 'h1', inView = false }) {
  const ref = useRef(null)
  const seen = useInView(ref, { once: true, margin: '-15% 0px' })
  const go = inView ? seen : true
  return (
    <Tag ref={ref} className={className}>
      {lines.map((line, i) => (
        <span key={i} className="line-mask">
          <motion.span
            initial={{ y: '110%' }}
            animate={go ? { y: '0%' } : { y: '110%' }}
            transition={{ duration: 1.1, ease: EASE, delay: delay + i * 0.09 }}
          >
            {line}
          </motion.span>
        </span>
      ))}
    </Tag>
  )
}

/** Fade + rise when scrolled into view. */
export function Reveal({ children, delay = 0, y = 28, className = '', as = 'div', once = true }) {
  const M = motion[as]
  return (
    <M
      className={className}
      initial={{ opacity: 0, y, filter: 'blur(8px)' }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      viewport={{ once, margin: '-10% 0px' }}
      transition={{ duration: 0.9, ease: EASE, delay }}
    >
      {children}
    </M>
  )
}

/** Element that leans toward the cursor (buttons). */
export function Magnetic({ children, strength = 0.35 }) {
  const ref = useRef(null)
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const sx = useSpring(x, { stiffness: 220, damping: 18, mass: 0.4 })
  const sy = useSpring(y, { stiffness: 220, damping: 18, mass: 0.4 })
  const move = (e) => {
    const r = ref.current.getBoundingClientRect()
    x.set((e.clientX - r.left - r.width / 2) * strength)
    y.set((e.clientY - r.top - r.height / 2) * strength)
  }
  const reset = () => { x.set(0); y.set(0) }
  return (
    <motion.span ref={ref} style={{ x: sx, y: sy, display: 'inline-flex' }} onMouseMove={move} onMouseLeave={reset}>
      {children}
    </motion.span>
  )
}

/** Animated number (counts up when the value changes). */
export function CountUp({ value, decimals = 0, suffix = '', duration = 1.4 }) {
  const [shown, setShown] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    const c = animate(from.current, value, {
      duration, ease: EASE,
      onUpdate: (v) => setShown(v),
    })
    from.current = value
    return () => c.stop()
  }, [value, duration])
  return <>{shown.toFixed(decimals)}{suffix}</>
}

export const Arrow = () => (
  <svg className="arrow" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M2 8h11M9 3.5 13.5 8 9 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

export const InfoIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }}>
    <circle cx="8" cy="8" r="6.5" stroke="currentColor" />
    <path d="M8 7.2V11M8 5v.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
)

export function Logo({ size = 34 }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 34 34" fill="none" aria-hidden="true">
      <rect width="34" height="34" rx="10" fill="#e5243b" />
      <path d="M14 8h6v6h6v6h-6v6h-6v-6H8v-6h6z" fill="#fff" />
      <motion.circle cx="17" cy="17" r="15.5" stroke="#e5243b" strokeWidth="1" fill="none"
        initial={{ scale: 1, opacity: 0.6 }} animate={{ scale: 1.25, opacity: 0 }}
        transition={{ duration: 2, repeat: Infinity, ease: 'easeOut' }} style={{ originX: '50%', originY: '50%' }} />
    </svg>
  )
}

/** Heartbeat line that draws itself on a loop. */
export function Ecg({ className = '', duration = 2.4, delay = 0 }) {
  const d = 'M0 28 H70 L80 28 L88 14 L96 40 L106 4 L116 50 L124 28 H190 L198 22 L206 28 H300'
  return (
    <svg className={`ecg ${className}`} viewBox="0 0 300 56" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} stroke="rgba(229,36,59,.12)" />
      <motion.path d={d} initial={{ pathLength: 0, opacity: 1 }} animate={{ pathLength: [0, 1, 1], opacity: [1, 1, 0] }}
        transition={{ duration, delay, repeat: Infinity, times: [0, 0.75, 1], ease: 'easeInOut' }} />
    </svg>
  )
}

export function Disclaimer() {
  return (
    <p className="disclaimer">
      <InfoIcon />
      <span>Research demo built for learning. Not a medical device and not medical advice. Always consult a qualified doctor.</span>
    </p>
  )
}

export function ApiErrorBox({ error }) {
  if (!error) return null
  const offline = error.status === 0 && !import.meta.env.VITE_API_URL // the terminal hint only makes sense locally
  return (
    <motion.div className="alert error" role="alert" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <InfoIcon />
      <div>
        <div>{error.message}</div>
        {offline && (
          <div style={{ marginTop: 6 }}>
            Start it in a terminal: <code>cd backend</code> then <code>python -m uvicorn app.main:app --port 8000</code>
          </div>
        )}
      </div>
    </motion.div>
  )
}
