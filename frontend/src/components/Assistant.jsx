import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { useStore } from '../store'

// "Ask MediScan": a floating chat that explains the app and the user's latest result (Azure OpenAI).
const SUGGEST = {
  liver: ['Explain my result in simple words', 'What do ALT and AST mean?', 'How does the RFXG model work?'],
  knee: ['Explain my result in simple words', 'What does the heatmap show?', 'What is KL grade?'],
  home: ['What can MediScan do?', 'How accurate are the models?', 'How do I use the knee scan?'],
  about: ['How was the liver model trained?', 'What is test-time augmentation?', 'Is this a medical device?'],
}

// tiny, safe formatter: **bold** and "- " bullets, no HTML injection
function Text({ text }) {
  const lines = text.split('\n')
  return lines.map((ln, i) => {
    const bullet = /^\s*[-*•]\s+/.test(ln)
    const parts = ln.replace(/^\s*[-*•]\s+/, '').split(/(\*\*[^*]+\*\*)/g)
    const body = parts.map((p, j) => (p.startsWith('**') && p.endsWith('**') ? <strong key={j}>{p.slice(2, -2)}</strong> : p))
    if (!ln.trim()) return <div key={i} className="chat-gap" />
    return bullet ? <div key={i} className="chat-li">{body}</div> : <p key={i}>{body}</p>
  })
}

// Friendly animated helper: blinks when idle, looks around while thinking, talks while explaining.
export function Avatar({ size = 40, mood = 'idle' }) {
  return (
    <svg className={`av ${mood}`} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <line x1="24" y1="9" x2="24" y2="3.5" stroke="#0e1b33" strokeWidth="2" strokeLinecap="round" />
      <circle className="av-bulb" cx="24" cy="3.5" r="2.6" fill="#e5243b" />
      <rect x="5" y="9" width="38" height="33" rx="13" fill="#fff" stroke="#0e1b33" strokeWidth="2" />
      <rect x="9.5" y="14" width="29" height="18" rx="9" fill="#0e1b33" />
      <g className="av-eyes">
        <ellipse className="av-eye" cx="18" cy="22" rx="2.6" ry="3.2" fill="#7ff0ea" />
        <ellipse className="av-eye" cx="30" cy="22" rx="2.6" ry="3.2" fill="#7ff0ea" />
      </g>
      <rect className="av-mouth" x="19" y="35" width="10" height="3" rx="1.5" fill="#e5243b" />
      <circle cx="11.5" cy="36" r="2" fill="#f9c6cc" />
      <circle cx="36.5" cy="36" r="2" fill="#f9c6cc" />
      <path d="M2 24h3M43 24h3" stroke="#0e1b33" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

const canSpeak = typeof window !== 'undefined' && ('speechSynthesis' in window || 'Audio' in window)
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
let audio = null
let raf = 0
let ctx = null
let gen = 0 // bumps on every stop, so a voice still downloading never starts after mute

// stop whatever is speaking (neural audio or browser voice)
export function stopSpeech() {
  gen++
  cancelAnimationFrame(raf)
  if (audio) { audio.onended = null; audio.pause(); audio = null }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel()
  document.documentElement.style.setProperty('--av-open', '0')
}

// fallback: the browser's built-in voice
function browserSpeak(text, onStart, onEnd) {
  if (!('speechSynthesis' in window)) return onEnd()
  const u = new SpeechSynthesisUtterance(text.replace(/\*\*/g, '').replace(/^\s*[-*•]\s+/gm, ''))
  const voices = window.speechSynthesis.getVoices()
  u.voice = voices.find((v) => v.lang === 'en-IN') || voices.find((v) => /en-(GB|US)/.test(v.lang)) || null
  u.onstart = onStart
  u.onend = onEnd
  u.onerror = onEnd
  window.speechSynthesis.speak(u)
}

// Azure AI Speech neural voice; the avatar's mouth follows the loudness of the audio
export async function speak(text, onStart, onEnd, onLive) {
  stopSpeech()
  const my = gen
  try {
    const res = await fetch(BASE + '/api/assistant/speak', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }),
    })
    if (!res.ok) throw new Error('voice ' + res.status)
    const blob = await res.blob()
    if (my !== gen) return onEnd() // muted / closed while loading
    const url = URL.createObjectURL(blob)
    const a = new Audio(url)
    audio = a
    let analyser = null
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)()
      await ctx.resume()
      analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      const src = ctx.createMediaElementSource(a)
      src.connect(analyser)
      analyser.connect(ctx.destination)
    } catch { analyser = null }
    const data = analyser ? new Uint8Array(analyser.fftSize) : null
    const tick = () => {
      if (analyser) {
        analyser.getByteTimeDomainData(data)
        let sum = 0
        for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sum += v * v }
        const level = Math.min(1, Math.sqrt(sum / data.length) * 5)
        document.documentElement.style.setProperty('--av-open', level.toFixed(2))
      }
      raf = requestAnimationFrame(tick)
    }
    const done = () => { stopSpeech(); URL.revokeObjectURL(url); onEnd() }
    a.onended = done
    a.onerror = done
    await a.play()
    if (my !== gen) { a.pause(); return onEnd() }
    onStart()
    onLive?.(!!analyser)
    tick()
  } catch {
    if (my !== gen) return onEnd()
    browserSpeak(text, onStart, onEnd) // no Azure voice configured -> browser voice
  }
}

export default function Assistant() {
  const view = useStore((s) => s.view)
  const context = useStore((s) => s.assistantContext)
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [typing, setTyping] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [voice, setVoice] = useState(false)
  const [live, setLive] = useState(false)
  const voiceRef = useRef(false)
  voiceRef.current = voice
  const listRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [msgs, busy])
  useEffect(() => {
    if (!typing) return
    const id = setInterval(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight }), 120)
    return () => clearInterval(id)
  }, [typing])
  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 250)
    else stopSpeech()
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const send = async (text) => {
    const q = (text ?? input).trim()
    if (!q || busy || typing) return
    const next = [...msgs, { role: 'user', content: q }]
    setMsgs(next)
    setInput('')
    setBusy(true)
    setError(null)
    try {
      const ctx = context && (context.page === view || view === 'about' || view === 'home') ? context : { page: view }
      let started = false
      const full = await api.chatStream(next, ctx, (piece) => {
        if (!started) {
          started = true
          setBusy(false)
          setTyping(true)
          setMsgs([...next, { role: 'assistant', content: piece, streaming: true }])
        } else {
          setMsgs((all) => all.map((m, k) => (k === all.length - 1 ? { ...m, content: m.content + piece } : m)))
        }
      })
      setMsgs((all) => all.map((m, k) => (k === all.length - 1 && m.streaming ? { ...m, streaming: false } : m)))
      if (full && voiceRef.current) speak(full, () => setSpeaking(true), () => setSpeaking(false), setLive)
    } catch (e) {
      setError(e.status === 501 ? 'The assistant is not set up on the server yet.' : e.message)
    } finally {
      setBusy(false)
      setTyping(false)
    }
  }

  const hasResult = context && context.page === view
  const mood = busy ? 'thinking' : typing || speaking ? 'talking' : 'idle'
  const toggleVoice = () => {
    stopSpeech()
    setSpeaking(false)
    setVoice((v) => !v)
  }
  const chips = SUGGEST[view] || SUGGEST.home

  return (
    <>
      <motion.button
        className={`chat-fab ${open ? 'is-open' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Close assistant' : 'Ask MediScan assistant'}
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 1.2, type: 'spring', stiffness: 260, damping: 20 }}
      >
        {open ? (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        ) : (
          <>
            <Avatar size={34} mood={hasResult ? 'wave' : 'idle'} />
            <span>Ask MediScan</span>
          </>
        )}
        {hasResult && !open && <i className="chat-dot" />}
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.aside
            className="chat-panel"
            role="dialog"
            aria-label="Ask MediScan assistant"
            data-lenis-prevent
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          >
            <header className="chat-head">
              <div className={`chat-avatar ${mood}`}><Avatar size={46} mood={mood + (speaking && live ? ' live' : '')} /></div>
              <div>
                <strong>Ask MediScan</strong>
                <span>{busy ? 'Thinking…' : typing || speaking ? 'Explaining…' : 'Explains your results · not a doctor'}</span>
              </div>
              {canSpeak && (
                <button className={`chat-voice ${voice ? 'on' : ''}`} onClick={toggleVoice} aria-label={voice ? 'Turn voice off' : 'Read answers aloud'} title={voice ? 'Voice on' : 'Read answers aloud'}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5L6 9H3v6h3l5 4z" />{voice ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /> : <path d="M22 9l-6 6M16 9l6 6" />}</svg>
                </button>
              )}
              {msgs.length > 0 && <button className="chat-clear" onClick={() => { setMsgs([]); setError(null); setTyping(false); stopSpeech(); setSpeaking(false) }}>Clear</button>}
            </header>

            <div className="chat-list" ref={listRef} role="log" aria-live="polite" aria-label="Conversation">
              {msgs.length === 0 && (
                <div className="chat-hello">
                  <p>Hi! I can explain {hasResult ? <strong>your {view} result</strong> : 'how MediScan works'}, what the markers mean and how the models were built.</p>
                </div>
              )}
              {msgs.map((m, i) => (
                <motion.div key={i} className={`chat-msg ${m.role}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                  {m.role === 'assistant' && m.streaming ? (
                    <><Text text={m.content} /><span className="chat-caret" aria-hidden="true" /></>
                  ) : m.role === 'assistant' ? (
                    <>
                      <Text text={m.content} />
                      {canSpeak && <button className="chat-say" onClick={() => (speaking ? (stopSpeech(), setSpeaking(false)) : speak(m.content, () => setSpeaking(true), () => setSpeaking(false), setLive))}>{speaking ? '■ Stop' : '▶ Listen'}</button>}
                    </>
                  ) : m.content}
                </motion.div>
              ))}
              {busy && <div className="chat-msg assistant typing"><i /><i /><i /><span>Reading your result…</span></div>}
              {error && <div className="chat-error">{error}</div>}
            </div>

            {msgs.length === 0 && (
              <div className="chat-chips">
                {chips.map((c) => <button key={c} className="chip" onClick={() => send(c)}>{c}</button>)}
              </div>
            )}

            <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send() }}>
              <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about your result…" maxLength={600} />
              <button type="submit" disabled={!input.trim() || busy || typing} aria-label="Send">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </button>
            </form>
            <p className="chat-note">AI can be wrong. Not medical advice.</p>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  )
}
