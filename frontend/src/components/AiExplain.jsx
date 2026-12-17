import { motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { useStore } from '../store'
import { Avatar, speak, stopSpeech } from './Assistant'

// Auto-generated, patient-friendly explanation shown under every result.
const SECTIONS = [
  { key: 'possible_issue', title: 'Possible issue', icon: '🩺' },
  { key: 'symptoms', title: 'Common symptoms', icon: '🔎' },
  { key: 'treatment', title: 'How doctors usually manage it', icon: '🏥' },
  { key: 'suggestions', title: 'What you can do', icon: '🌿' },
]

function toSpeech(d) {
  const list = (a) => (a || []).join('. ')
  return [d.headline, d.meaning, d.possible_issue, 'Common symptoms: ' + list(d.symptoms),
    'How doctors usually manage it: ' + list(d.treatment), 'What you can do: ' + list(d.suggestions), d.urgent, d.doctor]
    .filter(Boolean).join(' ')
}

export default function AiExplain({ context }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [speaking, setSpeaking] = useState(false)
  const key = JSON.stringify(context)
  const started = useRef(null)

  useEffect(() => {
    if (started.current === key) return
    started.current = key
    setData(null)
    setError(null)
    useStore.setState({ aiExplain: null })
    api.explain(context)
      .then((d) => { setData(d); useStore.setState({ aiExplain: { page: context.page, data: d } }) })
      .catch((e) => setError(e.message))
    return () => stopSpeech()
  }, [key])

  const listen = () => {
    if (speaking) { stopSpeech(); setSpeaking(false); return }
    speak(toSpeech(data), () => setSpeaking(true), () => setSpeaking(false))
  }

  return (
    <>
      <div className="divider" />
      <div className="aix">
        <div className="aix-head">
          <Avatar size={42} mood={!data && !error ? 'thinking' : speaking ? 'talking' : 'idle'} />
          <div>
            <p className="section-label" style={{ margin: 0 }}>AI explanation</p>
            <strong>{data ? data.headline : error ? 'Explanation unavailable' : 'Writing a simple explanation…'}</strong>
          </div>
          {data && (
            <button className={`aix-listen ${speaking ? 'on' : ''}`} onClick={listen}>
              {speaking ? '■ Stop' : '▶ Listen'}
            </button>
          )}
        </div>

        {!data && !error && (
          <div className="aix-skel">{[90, 75, 82, 60].map((w, i) => <i key={i} style={{ width: w + '%' }} />)}</div>
        )}
        {error && <p className="aix-error">{error}</p>}

        {data && (
          <motion.div initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.12 } } }}>
            <motion.p className="aix-meaning" variants={item}>{data.meaning}</motion.p>
            <div className="aix-grid">
              {SECTIONS.map((sec) => {
                const v = data[sec.key]
                if (!v || (Array.isArray(v) && !v.length)) return null
                return (
                  <motion.div key={sec.key} className="aix-card" variants={item}>
                    <h4><span>{sec.icon}</span>{sec.title}</h4>
                    {Array.isArray(v) ? <ul>{v.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p>{v}</p>}
                  </motion.div>
                )
              })}
            </div>
            {data.urgent && <motion.div className="aix-urgent" variants={item}><b>Seek urgent care if:</b> {data.urgent}</motion.div>}
            <motion.div className="aix-doctor" variants={item}>
              <span>👨‍⚕️</span>
              <p><b>Please consult a doctor in person.</b> {data.doctor} This explanation is AI-generated from a research model and can be wrong.</p>
            </motion.div>
          </motion.div>
        )}
      </div>
    </>
  )
}

const item = { h: { opacity: 0, y: 12 }, s: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } } }
