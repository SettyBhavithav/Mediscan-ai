import { motion } from 'framer-motion'
import { useCallback, useRef, useState } from 'react'
import { CountUp, EASE } from './ui'

const riskColor = (p) => (p >= 0.5 ? (p > 0.8 ? 'var(--bad)' : 'var(--warn)') : 'var(--ok)')

/** Circular gauge for the probability of liver disease. */
/** probability 0..1 -> "87.3%" */
export const fmtPct = (x) => (x * 100).toFixed(1) + '%'

export function RiskGauge({ p, size = 150 }) {
  const r = 62
  const c = 2 * Math.PI * r
  const col = riskColor(p)
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg viewBox="0 0 150 150" width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx="75" cy="75" r={r} fill="none" stroke="#eef1f5" strokeWidth="10" />
        {Array.from({ length: 40 }).map((_, i) => (
          <line key={i} x1="75" y1="4" x2="75" y2="8" stroke="rgba(14,27,51,.12)" strokeWidth="1"
            transform={`rotate(${i * 9} 75 75)`} />
        ))}
        <motion.circle
          cx="75" cy="75" r={r} fill="none" stroke={col} strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - p) }}
          transition={{ duration: 1.6, ease: EASE }}
          style={{ filter: `drop-shadow(0 4px 10px ${col})` }}
        />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
        <div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: Math.round(size * 0.155), fontWeight: 600, letterSpacing: '-.03em', lineHeight: 1, whiteSpace: 'nowrap' }}>
            <CountUp value={p * 100} decimals={1} suffix="%" />
          </div>
          <div className="mono muted" style={{ fontSize: Math.max(8, Math.round(size * 0.06)), letterSpacing: '.1em', marginTop: 5, lineHeight: 1.3 }}>DISEASE<br />RISK</div>
        </div>
      </div>
    </div>
  )
}

/** Diverging bars: right = pushed toward liver disease, left = toward healthy. */
export function FactorBars({ factors, limit = 8 }) {
  const shown = factors.slice(0, limit)
  const max = Math.max(...shown.map((f) => Math.abs(f.contribution)), 0.01)
  return (
    <div>
      {shown.map((f, i) => {
        const w = (Math.abs(f.contribution) / max) * 50
        const pos = f.contribution >= 0
        const flagged = f.status !== 'normal'
        return (
          <div className="factor" key={f.key}>
            <span className="factor-name" title={f.label}>
              {f.label.replace(/ \(.*\)/, '')}
            </span>
            <div className="factor-bar">
              <motion.div
                className="factor-fill"
                style={{ background: pos ? 'var(--bad)' : 'var(--ok)', [pos ? 'left' : 'right']: '50%' }}
                initial={{ width: 0 }}
                animate={{ width: `${w}%` }}
                transition={{ duration: 1, ease: EASE, delay: 0.3 + i * 0.06 }}
              />
            </div>
            <span className="factor-val" style={{ color: flagged ? 'var(--warn)' : undefined }}>
              {f.key === 'gender' ? (f.value === 1 ? 'M' : 'F') : f.value}
              {flagged ? (f.status === 'high' ? ' ↑' : ' ↓') : ''}
            </span>
          </div>
        )
      })}
      <div className="legend"><span>← toward healthy</span><span>toward liver disease →</span></div>
    </div>
  )
}

export function ProbBars({ probs, colors }) {
  return (
    <div>
      {probs.map((p, i) => (
        <div className="prob" key={p.label}>
          <div className="prob-top">
            <span>{p.label} <span className="muted mono" style={{ fontSize: 11 }}>{p.kl_range}</span></span>
            <span className="mono">{(p.p * 100).toFixed(1)}%</span>
          </div>
          <div className="prob-track">
            <motion.div className="prob-fill" style={{ background: colors[p.label] }}
              initial={{ width: 0 }} animate={{ width: `${p.p * 100}%` }}
              transition={{ duration: 1.2, ease: EASE, delay: 0.2 + i * 0.1 }} />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Drag the handle to compare the X-ray with the Grad-CAM heatmap. */
export function CompareSlider({ before, after }) {
  const box = useRef(null)
  const [x, setX] = useState(50)
  const drag = useRef(false)
  const setFrom = useCallback((clientX) => {
    const r = box.current.getBoundingClientRect()
    setX(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)))
  }, [])
  return (
    <div
      ref={box}
      className="compare interactive"
      role="slider" aria-label="Compare X-ray and heatmap" aria-valuenow={Math.round(x)} aria-valuemin={0} aria-valuemax={100} tabIndex={0}
      onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); setFrom(e.clientX) }}
      onPointerMove={(e) => drag.current && setFrom(e.clientX)}
      onPointerUp={() => (drag.current = false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') setX((v) => Math.max(0, v - 5))
        if (e.key === 'ArrowRight') setX((v) => Math.min(100, v + 5))
      }}
    >
      <img src={after} alt="Grad-CAM heatmap over the X-ray" />
      <img src={before} alt="Original X-ray" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }} />
      <span className="compare-tag" style={{ left: 10 }}>X-RAY</span>
      <span className="compare-tag" style={{ right: 10 }}>GRAD-CAM</span>
      <div className="compare-handle" style={{ left: `${x}%` }}>
        <div className="compare-knob">⇆</div>
      </div>
    </div>
  )
}

/** Drag & drop / click to choose an image. */
export function Dropzone({ onFile }) {
  const [over, setOver] = useState(false)
  const input = useRef(null)
  const pick = (f) => f && f.type.startsWith('image/') && onFile(f)
  return (
    <label
      className={`drop interactive ${over ? 'over' : ''}`}
      aria-label="Choose a knee X-ray image"
      tabIndex={0}
      role="button"
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.querySelector('input')?.click() } }}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files?.[0]) }}
    >
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
      <div>
        <div className="drop-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M12 16V4m0 0-4.5 4.5M12 4l4.5 4.5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </div>
        <div style={{ fontWeight: 600 }}>Drop a knee X-ray here</div>
        <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>or click to browse · PNG or JPG · front (AP) view</div>
      </div>
    </label>
  )
}
