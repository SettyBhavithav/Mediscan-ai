import Recent from '../components/Recent'
import { saveRecent, shrink } from '../lib/history'
import AiExplain from '../components/AiExplain'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { CompareSlider, Dropzone, ProbBars } from '../components/results'
import { ApiErrorBox, Arrow, Disclaimer, EASE, InfoIcon, Magnetic, RevealLines } from '../components/ui'
import { api } from '../lib/api'
import { KNEE_GRADES, KNEE_SAMPLES } from '../lib/data'
import { kneeReport } from '../lib/report'
import { useStore } from '../store'
const aiFor = (page) => { const a = useStore.getState().aiExplain; return a && a.page === page ? a.data : null }

const COLORS = { Healthy: 'var(--ok)', Moderate: 'var(--warn)', Severe: 'var(--bad)' }

export default function Knee() {
  const setGrade = useStore((s) => s.setKneeGrade)
  const setScanning = useStore((s) => s.setScanning)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [tta, setTta] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)

  useEffect(() => () => setScanning(null), [setScanning])
  // TTA on by default with a GPU (fast); off on the cloud CPU server (about 4x faster), user can still switch it on
  useEffect(() => { api.kneeInfo().then((i) => typeof i.default_tta === 'boolean' && setTta(i.default_tta)).catch(() => {}) }, [])
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview])

  const choose = (f) => {
    setFile(f)
    setPreview(URL.createObjectURL(f))
    setResult(null)
    setError(null)
    setGrade(null)
  }

  const pickSample = async (s) => {
    try {
      const blob = await fetch(s.file).then((r) => {
        if (!r.ok) throw new Error()
        return r.blob()
      })
      choose(new File([blob], s.file.split('/').pop(), { type: blob.type || 'image/png' }))
    } catch {
      setError({ message: `Sample image ${s.file} is missing from frontend/public/samples.`, status: 404 })
    }
  }

  const analyse = async () => {
    if (!file) return
    setBusy(true)
    setError(null)
    setScanning('knee')
    const started = performance.now()
    try {
      const r = await api.predictKnee(file, tta)
      const wait = Math.max(0, 1400 - (performance.now() - started))
      await new Promise((res) => setTimeout(res, wait))
      setResult(r)
      setGrade(r.class_index)
      const { image, gradcam, ...small } = r // drop the big images
      useStore.getState().setAssistantContext({ page: 'knee', result: small })
      Promise.all([shrink(r.image), shrink(r.gradcam)]).then(([image, gradcam]) =>
        saveRecent('knee', { r: { ...small, image, gradcam } }))
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
      setScanning(null)
    }
  }

  const reset = () => {
    setResult(null)
    setFile(null)
    setPreview(null)
    setGrade(null)
  }

  return (
    <div className="page">
      <div className="container analysis">
        <div className="stage-caption">
          <span className="eyebrow teal"><i className="pulse-dot" /> Knee · ConvNeXt + Swin + DINO</span>
          <RevealLines className="display h2" delay={0.15} lines={['Knee X-ray', 'grading.']} as="h1" />
          <motion.p className="lead" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5, duration: 1 }}>
            Real knee bones from the Visible Human atlas. After the analysis the joint space narrows and
            bony spurs appear as the grade rises, the same signs a radiologist looks for.
          </motion.p>
        </div>

        <motion.div className="panel" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 1, ease: EASE, delay: 0.2 }}>
          <span className="panel-accent teal" />
          <AnimatePresence mode="wait" initial={false}>
            {!result ? (
              <motion.div key="upload" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.5, ease: EASE }}>
                <div className="panel-head">
                  <div>
                    <div className="section-label">Step 1 · Image</div>
                    <h2 className="panel-title">Upload a knee X-ray</h2>
                  </div>
                </div>

                {!preview ? (
                  <Dropzone onFile={choose} />
                ) : (
                  <div className="preview">
                    <img src={preview} alt="Selected knee X-ray" />
                    {busy && <><div className="grid-overlay" /><div className="scanline" /></>}
                  </div>
                )}

                <p className="section-label" style={{ marginTop: 22 }}>Or try a sample from the test set</p>
                <div className="samples">
                  {KNEE_SAMPLES.map((s) => (
                    <button key={s.name} className="sample" onClick={() => pickSample(s)} disabled={busy}>
                      <img src={s.file} alt={`${s.name} sample X-ray`} onError={(e) => (e.currentTarget.style.opacity = 0.15)} />
                      <span>{s.name} · {s.note}</span>
                    </button>
                  ))}
                </div>

                <div className="divider" />
                <div className="toggle">
                  <div>
                    <div style={{ fontWeight: 500 }}>Test-time augmentation ×4</div>
                    <div className="muted" style={{ fontSize: 12.5 }}>Average of original, flipped and ±5° rotated views (95.2% vs 93.1%)</div>
                  </div>
                  <button className={`switch ${tta ? 'on' : ''}`} role="switch" aria-checked={tta} aria-label="Test-time augmentation" onClick={() => setTta((v) => !v)} />
                </div>

                <div style={{ marginTop: 14, display: 'grid', gap: 12 }}>
                  <ApiErrorBox error={error} />
                  <div style={{ display: 'flex', gap: 10 }}>
                    {preview && !busy && <button className="btn btn-ghost" onClick={reset}>Clear</button>}
                    <button className="btn btn-teal" style={{ flex: 1 }} disabled={!file || busy} onClick={analyse}>
                      {busy ? 'Reading the X-ray…' : file ? <>Grade this knee <Arrow /></> : 'Choose an image first'}
                    </button>
                  </div>
                </div>
                <Disclaimer />
                <Recent
                  page="knee"
                  onOpen={(it) => { setResult(it.r); setGrade(it.r.class_index) }}
                  render={(it) => ({
                    thumb: it.r.image,
                    title: `${it.r.label} (${it.r.kl_range})`,
                    tone: it.r.label === 'Healthy' ? 'ok' : it.r.label === 'Moderate' ? 'warn' : 'bad',
                    sub: `Confidence ${(it.r.confidence * 100).toFixed(1)}%`,
                  })}
                />
              </motion.div>
            ) : (
              <KneeResult key="result" r={result} onBack={reset} />
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  )
}

function KneeResult({ r, onBack }) {
  const g = KNEE_GRADES[r.label]
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.6, ease: EASE }}>
      <p className="sr-only" role="status">{`Result ready: ${r.label}, ${r.kl_range}, confidence ${(r.confidence * 100).toFixed(1)} percent.`}</p>
      <div className="section-label">Step 2 · Result</div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, margin: '8px 0 16px' }}>
        <div>
          <span className={`badge ${r.label === 'Healthy' ? 'ok' : r.label === 'Moderate' ? 'warn' : 'bad'}`}>{r.kl_range}</span>
          <div className="verdict" style={{ color: g.color }}>{r.label}{r.label !== 'Healthy' ? ' OA' : ''}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 30, fontWeight: 600 }}>{(r.confidence * 100).toFixed(1)}%</div>
          <div className="muted mono" style={{ fontSize: 10.5, letterSpacing: '.1em' }}>CONFIDENCE</div>
        </div>
      </div>

      {r.warning && <div className="alert warn" style={{ marginBottom: 14 }}><InfoIcon /><span>{r.warning}</span></div>}

      <CompareSlider before={r.image} after={r.gradcam} />
      <p className="muted" style={{ fontSize: 12.5, margin: '8px 0 0' }}>
        Drag the handle. Warm colours show the regions that most drove the prediction (Grad-CAM, ConvNeXt branch).
      </p>

      <div className="divider" />
      <p className="section-label">Class probabilities</p>
      <ProbBars probs={r.probabilities} colors={COLORS} />
      <p style={{ color: 'var(--ink-2)', fontSize: 14, marginTop: 16 }}>{g.text}</p>

      <div className="stat-grid" style={{ marginTop: 16 }}>
        <div className="stat"><b>{r.tta_views}×</b><span>views averaged</span></div>
        <div className="stat"><b>{r.latency_ms.prediction} ms</b><span>model time</span></div>
        <div className="stat"><b>{r.device === 'cuda' ? 'GPU' : 'CPU'}</b><span>device</span></div>
      </div>

      <AiExplain context={{ page: 'knee', result: { label: r.label, kl_range: r.kl_range, confidence: r.confidence, probabilities: r.probabilities, focus: r.focus, warning: r.warning } }} />
      <div className="divider" />
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <Magnetic><button className="btn btn-ghost btn-sm" onClick={onBack}>← Another X-ray</button></Magnetic>
        <Magnetic><button className="btn btn-teal btn-sm" onClick={() => kneeReport(r, aiFor('knee'))}>Download report (PDF)</button></Magnetic>
      </div>
      <Disclaimer />
    </motion.div>
  )
}
