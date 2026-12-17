import Developer from '../components/Developer'
import { motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Arrow, EASE, Ecg, Magnetic, Reveal, RevealLines } from '../components/ui'
import { api } from '../lib/api'
import { KNEE_METRICS, LINKS } from '../lib/data'
import { useStore } from '../store'

const Icon = {
  input: <svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M4 7h16M4 12h10M4 17h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>,
  cpu: <svg width="22" height="22" viewBox="0 0 24 24" fill="none"><rect x="6" y="6" width="12" height="12" rx="2.5" stroke="currentColor" strokeWidth="2" /><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>,
  eye: <svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" stroke="currentColor" strokeWidth="2" /><circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" /></svg>,
}

export default function Home() {
  const introDone = useStore((s) => s.introDone)
  const setScroll = useStore((s) => s.setScroll)
  const [liverAcc, setLiverAcc] = useState(null)

  // scroll progress drives the camera through the body
  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      setScroll(max > 0 ? window.scrollY / max : 0)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      setScroll(0)
    }
  }, [setScroll])

  useEffect(() => {
    api.liverInfo().then((i) => i.ready && setLiverAcc(i.metrics.test_rfxg.accuracy)).catch(() => {})
  }, [])

  return (
    <div className="home">
      {/* ---------- HERO ---------- */}
      <section className="hero" style={{ position: 'relative' }}>
        <div className="hero-inner">
          {introDone && (
            <>
              <motion.div className="eyebrow" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.8, ease: EASE, delay: 0.2 }}>
                <i className="pulse-dot" /> Explainable medical AI · Research demo
              </motion.div>
              <RevealLines
                className="display h1"
                delay={0.3}
                lines={['See inside', <span key="b" className="gradient-text">the human body</span>, 'with AI.']}
              />
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }} style={{ maxWidth: 420, marginTop: 18 }}>
                <Ecg />
              </motion.div>
              <motion.p className="lead" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, ease: EASE, delay: 0.75 }} style={{ marginTop: 8 }}>
                Two research models in one place: a blood-panel classifier for <b className="red-text">liver disease</b> and a
                264M-parameter vision network that grades <b className="teal-text">knee osteoarthritis</b> from X-rays.
                Every result explains <em>why</em>.
              </motion.p>
              <motion.div className="hero-cta" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, ease: EASE, delay: 0.9 }}>
                <Magnetic><Link to="/liver" className="btn btn-primary">Analyse a liver panel <Arrow /></Link></Magnetic>
                <Magnetic><Link to="/knee" className="btn btn-teal">Grade a knee X-ray <Arrow /></Link></Magnetic>
              </motion.div>
              <motion.div className="hero-stats" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, ease: EASE, delay: 1.1 }}>
                <div className="kpi red"><b>{liverAcc ? `${liverAcc}%` : '99.6%'}</b><span>Liver accuracy, held-out & de-duplicated</span></div>
                <div className="kpi teal"><b>{KNEE_METRICS.accuracy}%</b><span>Knee accuracy on {KNEE_METRICS.testImages.toLocaleString()} test X-rays</span></div>
                <div className="kpi blue"><b>IEEE</b><span>Published at ICOCT 2025</span></div>
              </motion.div>
            </>
          )}
        </div>
        {introDone && (
          <motion.div className="scroll-hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.6 }}>
            SCROLL TO SCAN <i />
          </motion.div>
        )}
      </section>

      {/* ---------- LIVER ---------- */}
      <section>
        <Reveal className="feature right">
          <span className="eyebrow"><i className="pulse-dot" /> 01 · Liver</span>
          <h2 className="display h2" style={{ marginTop: 14 }}>Ten blood markers. <span className="red-text">One clear answer.</span></h2>
          <p className="lead" style={{ fontSize: 16 }}>
            A Random Forest feeds an XGBoost model (RFXG). Each prediction is split into how much every
            marker pushed the result.
          </p>
          <ul>
            <li>Bilirubin, ALP, ALT, AST, proteins, albumin, A/G ratio</li>
            <li>Out-of-range values flagged as you type</li>
            <li>Per-marker explanation for every patient</li>
          </ul>
          <Magnetic><Link to="/liver" className="btn btn-primary">Open liver analysis <Arrow /></Link></Magnetic>
        </Reveal>
      </section>

      {/* ---------- KNEE ---------- */}
      <section>
        <Reveal className="feature teal">
          <span className="eyebrow teal"><i className="pulse-dot" /> 02 · Knee</span>
          <h2 className="display h2" style={{ marginTop: 14 }}>A second pair of eyes <span className="teal-text">on X-rays.</span></h2>
          <p className="lead" style={{ fontSize: 16 }}>
            ConvNeXt, Swin Transformer and self-supervised DINO each read the X-ray; a fusion head decides
            Healthy, Moderate or Severe. Grad-CAM shows where it looked.
          </p>
          <div className="spec" style={{ margin: '22px 0 26px' }}>
            <div className="stat"><b className="teal-text">{KNEE_METRICS.accuracy}%</b><span>accuracy (TTA×4)</span></div>
            <div className="stat"><b>{KNEE_METRICS.qwk}</b><span>quadratic kappa</span></div>
            <div className="stat"><b>{KNEE_METRICS.auc}</b><span>macro AUC</span></div>
          </div>
          <Magnetic><Link to="/knee" className="btn btn-teal">Open knee analysis <Arrow /></Link></Magnetic>
        </Reveal>
      </section>

      {/* ---------- HOW ---------- */}
      <section>
        <div style={{ width: '100%' }}>
          <div className="container" style={{ marginBottom: 40 }}>
            <Reveal><span className="eyebrow"><i className="pulse-dot" /> How it works</span></Reveal>
            <RevealLines as="h2" inView className="display h2" lines={['From raw input', 'to an explained result.']} />
          </div>
          <div className="steps">
            {[
              ['01', 'Input', 'Type lab values or drop an X-ray. Values are checked against clinical reference ranges as you type.', 'var(--red)', Icon.input],
              ['02', 'Inference', 'A FastAPI backend runs the trained models: RFXG for the liver and a three-backbone fusion network for the knee.', 'var(--blue)', Icon.cpu],
              ['03', 'Explanation', 'Per-marker contributions for the liver and a Grad-CAM heatmap for the knee show why, not just what.', 'var(--teal)', Icon.eye],
            ].map(([i, t, d, c, ic], k) => (
              <Reveal key={i} delay={k * 0.1}>
                <div className="step">
                  <span className="idx">{i}</span>
                  <div className="icon" style={{ background: c, boxShadow: `0 10px 24px -10px ${c}` }}>{ic}</div>
                  <h3 className="h3">{t}</h3>
                  <p>{d}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- OUTRO ---------- */}
      <section className="outro">
        <Reveal><span className="eyebrow"><i className="pulse-dot" /> Built by Setty Bhavithav</span></Reveal>
        <RevealLines as="h2" inView className="display h2" lines={['Pick an organ.', <span key="s" className="gradient-text">Start the scan.</span>]} />
        <Reveal delay={0.15}>
          <div className="hero-cta">
            <Magnetic><Link to="/liver" className="btn btn-primary">Liver <Arrow /></Link></Magnetic>
            <Magnetic><Link to="/knee" className="btn btn-teal">Knee <Arrow /></Link></Magnetic>
            <Magnetic><Link to="/about" className="btn btn-ghost">How the models were validated</Link></Magnetic>
          </div>
        </Reveal>
      </section>

      <Developer />

      <footer className="footer">
        <span>© {new Date().getFullYear()} Setty Bhavithav · Research demo, not medical advice · 3D anatomy: Human Reference Atlas (HuBMAP), CC BY 4.0</span>
        <nav>
          <a href={LINKS.github} target="_blank" rel="noreferrer">GitHub ↗</a>
          <a href={LINKS.linkedin} target="_blank" rel="noreferrer">LinkedIn ↗</a>
          <a href={LINKS.portfolio} target="_blank" rel="noreferrer">Portfolio ↗</a>
        </nav>
      </footer>
    </div>
  )
}
