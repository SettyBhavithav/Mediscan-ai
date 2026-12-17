import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store'
import { LABELS } from '../three/labels'
import { EASE } from './ui'

/**
 * Anatomy callouts pinned to the 3D model: a dot on the structure, an angled
 * leader line and a label. <LabelProjector /> (inside the canvas) positions them
 * every frame and keeps labels from overlapping.
 */
export default function Callouts() {
  const view = useStore((s) => s.view)
  const introDone = useStore((s) => s.introDone)
  const scroll = useStore((s) => s.scroll)
  const navigate = useNavigate()
  const hidden = !introDone || (view === 'home' && scroll > 0.06)
  const list = hidden ? [] : LABELS[view] || []

  return (
    <div className="callouts">
      {list.map((l, i) => (
        <div key={`${view}-${l.id}`} data-callout={l.id} className={`callout ${l.side} ${l.tone}`}>
          <motion.span className="callout-dot"
            initial={{ scale: 0 }} animate={{ scale: 1 }}
            transition={{ duration: 0.5, ease: EASE, delay: 1 + i * 0.12 }} />
          <span className="callout-arm">
            <motion.span className="callout-line"
              initial={{ scaleX: 0 }} animate={{ scaleX: 1 }}
              transition={{ duration: 0.6, ease: EASE, delay: 1.1 + i * 0.12 }} />
          </span>
          <motion.button
            type="button"
            className="callout-label"
            tabIndex={l.to ? 0 : -1}
            onClick={() => l.to && navigate(l.to)}
            initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: EASE, delay: 1.25 + i * 0.12 }}
          >
            <b>{l.title}{l.to && <span className="callout-go">→</span>}</b>
            <span>{l.sub}</span>
          </motion.button>
        </div>
      ))}
    </div>
  )
}
