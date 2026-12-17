import { AnimatePresence, motion } from 'framer-motion'
import { ReactLenis, useLenis } from 'lenis/react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import Assistant from './components/Assistant'
import Callouts from './components/Callouts'
import WakeNotice from './components/WakeNotice'
import { Loader, Nav } from './components/Chrome'
import { EASE } from './components/ui'
import About from './pages/About'
import Home from './pages/Home'
import Knee from './pages/Knee'
import Liver from './pages/Liver'
import { useStore } from './store'

// The WebGL scene is the heaviest part: load it as its own chunk.
const Scene = lazy(() => import('./three/Scene'))

const VIEW = { '/': 'home', '/liver': 'liver', '/knee': 'knee', '/about': 'about' }

function Page({ children }) {
  return (
    <motion.main
      initial={{ opacity: 0, y: 24, filter: 'blur(10px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      exit={{ opacity: 0, y: -16, filter: 'blur(10px)' }}
      transition={{ duration: 0.7, ease: EASE }}
    >
      {children}
    </motion.main>
  )
}

function RouteSync() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const lenis = useLenis()
  const setView = useStore((s) => s.setView)

  // the camera follows the route; the page jumps to the top on every route change
  useEffect(() => {
    setView(VIEW[pathname] || 'home')
    if (lenis) lenis.scrollTo(0, { immediate: true })
    else window.scrollTo(0, 0)
    const titles = { '/liver': 'Liver analysis', '/knee': 'Knee X-ray grading', '/about': 'Models' }
    document.title = titles[pathname] ? `${titles[pathname]} — MediScan AI` : 'MediScan AI — Liver & Knee Diagnostics'
  }, [pathname, setView, lenis])

  // clicks on the 3D hotspots arrive as a DOM event
  useEffect(() => {
    const go = (e) => navigate(e.detail)
    window.addEventListener('mediscan:navigate', go)
    return () => window.removeEventListener('mediscan:navigate', go)
  }, [navigate])

  return null
}

export default function App() {
  const location = useLocation()
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // the intro loader says when to build the 3D scene (after its counter reaches 100%)
  const [show3d, setShow3d] = useState(false)
  useEffect(() => {
    const go = () => setShow3d(true)
    window.addEventListener('mediscan:start3d', go)
    const t = setTimeout(go, 16000) // safety net
    return () => { window.removeEventListener('mediscan:start3d', go); clearTimeout(t) }
  }, [])

  return (
    <ReactLenis root options={{ lerp: reduced ? 1 : 0.085, smoothWheel: !reduced }}>
      <a className="skip-link" href="#main">Skip to content</a>
      <RouteSync />
      <Suspense fallback={null}>
        {show3d && <Scene />}
      </Suspense>
      <Callouts />
      <Loader />
      <Nav />
      <Assistant />
      <WakeNotice />
      <div className="ui" id="main" tabIndex={-1}>
        <AnimatePresence mode="wait">
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={<Page><Home /></Page>} />
            <Route path="/liver" element={<Page><Liver /></Page>} />
            <Route path="/knee" element={<Page><Knee /></Page>} />
            <Route path="/about" element={<Page><About /></Page>} />
            <Route path="*" element={<Page><Home /></Page>} />
          </Routes>
        </AnimatePresence>
      </div>
    </ReactLenis>
  )
}
