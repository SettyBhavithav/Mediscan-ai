import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api } from '../lib/api'
import { useStore } from '../store'
import { EASE, Ecg, Logo } from './ui'

const LINKS = [
  { to: '/', label: 'Home' },
  { to: '/liver', label: 'Liver' },
  { to: '/knee', label: 'Knee' },
  { to: '/about', label: 'Models' },
]

export function Nav() {
  const { pathname } = useLocation()
  return (
    <motion.header
      className="nav"
      initial={{ y: -30, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 1, ease: EASE, delay: 0.3 }}
    >
      <Link to="/" className="brand" aria-label="MediScan AI home">
        <Logo />
        <span>MediScan<span className="accent">.</span></span>
        <small>AI</small>
      </Link>
      <nav className="nav-links" aria-label="Main">
        {LINKS.map((l) => {
          const active = pathname === l.to
          return (
            <Link key={l.to} to={l.to} className={`nav-link ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined}>
              {active && <motion.span layoutId="nav-pill" className="nav-pill" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
              {l.label}
            </Link>
          )
        })}
      </nav>
      <div className="nav-right">
        <BackendStatus />
      </div>
    </motion.header>
  )
}

/** Polls /api/health so you always see whether the models are up. */
export function BackendStatus() {
  const [h, setH] = useState(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    let alive = true
    let timer
    let fast = false
    const tick = async () => {
      try {
        const r = await api.health()
        fast = !!r?.knee?.loading
        if (alive) { setH(r); setErr(false) }
      } catch {
        if (alive) setErr(true)
      }
      // poll faster while the knee model is still loading
      if (alive) timer = setTimeout(tick, fast ? 2500 : 8000)
    }
    tick()
    return () => { alive = false; clearTimeout(timer) }
  }, [])

  let tone = 'warn'
  let text = 'Connecting'
  if (err) { tone = 'bad'; text = 'API offline' }
  else if (h) {
    const both = h.liver?.ready && h.knee?.ready
    tone = both ? 'ok' : 'warn'
    text = both ? 'Models online' : h.knee?.loading ? 'Loading knee model' : 'Partly online'
  }
  const title = h ? `Liver: ${h.liver?.ready ? 'ready' : h.liver?.error || 'not ready'}\nKnee: ${h.knee?.ready ? `ready (${h.knee.device})` : h.knee?.loading ? 'loading…' : h.knee?.error || 'not ready'}` : undefined
  return (
    <span className="status" title={title}>
      <i className={`dot ${tone}`} />
      <span className="label">{text}</span>
    </span>
  )
}

/** Intro: counts to 100 as the 3D anatomy files download, then the curtain lifts. */
export function Loader() {
  const done = useStore((s) => s.introDone)
  const setDone = useStore((s) => s.setIntroDone)
  const [n, setN] = useState(0)

  useEffect(() => {
    // 1) Count 0 -> 100 smoothly while the 3D models download. Downloading does not block the page,
    //    so the number never freezes. 2) At 100 the 3D scene starts building (that briefly blocks the
    //    page, but the screen is still by then). 3) When the scene is ready the loader slides away.
    const files = ['/models/skin.glb', '/models/liver.glb', '/models/knee-r.glb', '/models/knee-l.glb']
    const got = files.map(() => 0)
    const size = files.map(() => 0)
    let downloaded = false
    const ctrl = new AbortController()
    Promise.all(files.map(async (url, k) => {
      try {
        const res = await fetch(url, { signal: ctrl.signal })
        size[k] = +res.headers.get('content-length') || 0
        const reader = res.body.getReader()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          got[k] += value.length
        }
      } catch { /* offline or aborted: the time limit below still finishes the intro */ }
      got[k] = size[k] = Math.max(got[k], size[k], 1)
    })).then(() => { downloaded = true })

    let sceneReady = false
    const ready = () => { sceneReady = true }
    window.addEventListener('mediscan:scene-ready', ready)
    window.addEventListener('mediscan:scene-error', ready)

    const start = performance.now()
    let shown = 0
    let started3d = false
    let reachedAt = 0
    const timer = setInterval(() => {
      const now = performance.now()
      const t = Math.min(1, (now - start) / 1600) // minimum time for the intro
      const ease = 1 - Math.pow(1 - t, 3)
      const total = size.reduce((a, b) => a + b, 0)
      const bytes = downloaded ? 1 : total ? got.reduce((a, b) => a + b, 0) / total : 0
      const slow = now - start > 15000 // never block the site on a slow network
      const target = Math.min(ease, downloaded || slow ? 1 : bytes * 0.98)
      shown = Math.min(target, shown + Math.min(0.02, Math.max(0.003, (target - shown) * 0.15)))
      setN(Math.round(shown * 100))
      if (shown >= 1 && !started3d) {
        started3d = true
        reachedAt = now
        window.dispatchEvent(new Event('mediscan:start3d'))
      }
      // leave once the scene has mounted (or after 8 s at 100%, whatever happens)
      if (started3d && (sceneReady || now - reachedAt > 8000)) {
        clearInterval(timer)
        setTimeout(setDone, 200)
      }
    }, 16)

    return () => {
      clearInterval(timer)
      ctrl.abort()
      window.removeEventListener('mediscan:scene-ready', ready)
      window.removeEventListener('mediscan:scene-error', ready)
    }
  }, [setDone])

  return (
    <AnimatePresence>
      {!done && (
        <motion.div
          className="loader"
          exit={{ clipPath: 'inset(0 0 100% 0)' }}
          initial={{ clipPath: 'inset(0 0 0% 0)' }}
          transition={{ duration: 1.1, ease: [0.76, 0, 0.24, 1] }}
        >
          <div className="loader-top">
            <span className="brand" style={{ letterSpacing: '-0.03em', fontSize: 18, color: 'var(--ink)' }}><Logo size={30} /> MediScan<span className="accent">.</span></span>
            <span>PREPARING 3D ANATOMY</span>
          </div>
          <div className="loader-welcome">
            {/* pure CSS animations: they stay smooth while the 3D scene is being prepared */}
            <span className="loader-eyebrow lw lw-1"><i className="pulse-dot" /> Welcome to</span>
            <h1 className="loader-title" aria-label="MediScan AI">
              <span className="lw lw-2">Medi</span><span className="lw lw-3">Scan</span><span className="lw lw-4 accent"> AI</span>
            </h1>
            <p className="loader-sub lw lw-5">AI-powered liver and knee diagnostics, explained in plain language.</p>
          </div>
          <div>
            <Ecg duration={1.6} />
            <div className="loader-count">{String(n).padStart(3, '0')}<span>%</span></div>
            <div className="loader-bar"><motion.i style={{ scaleX: n / 100 }} /></div>
            <div className="loader-note">Anatomy: Human Reference Atlas (NIH / HuBMAP), Visible Human Project · CC BY 4.0</div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
