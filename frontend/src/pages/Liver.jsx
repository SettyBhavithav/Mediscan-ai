import Recent from '../components/Recent'
import { saveRecent } from '../lib/history'
import AiExplain from '../components/AiExplain'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useState } from 'react'
import { FactorBars, fmtPct, RiskGauge } from '../components/results'
import { ApiErrorBox, Arrow, Disclaimer, EASE, Magnetic, RevealLines } from '../components/ui'
import { api } from '../lib/api'
import { LIVER_MARKERS, LIVER_REPORT_SAMPLES, LIVER_SAMPLES } from '../lib/data'
import { liverReport } from '../lib/report'
import { useStore } from '../store'
const aiFor = (page) => { const a = useStore.getState().aiExplain; return a && a.page === page ? a.data : null }

const EMPTY = { age: '', gender: 1, tbil: '', dbil: '', alkphos: '', sgpt: '', sgot: '', tp: '', alb: '', ag: '' }

function statusOf(m, v) {
  if (v === '' || v == null || Number.isNaN(+v)) return 'empty'
  return +v < m.low ? 'low' : +v > m.high ? 'high' : 'normal'
}

/** Where the value sits on a scale from 0 to ~2.5x the upper normal limit. */
function RangeBar({ m, v }) {
  const span = m.high * 2.5
  const pct = (x) => Math.max(0, Math.min(100, (x / span) * 100))
  const st = statusOf(m, v)
  return (
    <div className="range-track" aria-hidden="true">
      <div className="range-normal" style={{ left: `${pct(m.low)}%`, width: `${pct(m.high) - pct(m.low)}%` }} />
      {st !== 'empty' && <div className={`range-dot ${st}`} style={{ left: `${pct(+v)}%` }} />}
    </div>
  )
}

export default function Liver() {
  const setRisk = useStore((s) => s.setLiverRisk)
  const setScanning = useStore((s) => s.setScanning)
  const [values, setValues] = useState(EMPTY)
  const [sample, setSample] = useState(null)
  const [samples, setSamples] = useState(LIVER_SAMPLES)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const [auto, setAuto] = useState({})       // keys filled from an uploaded report -> true
  const [report, setReport] = useState(null) // { busy, preview, name, info, error }

  useEffect(() => {
    api.liverInfo().then((i) => i.ready && i.samples?.length && setSamples(i.samples)).catch(() => {})
    return () => setScanning(null)
  }, [setScanning])

  const complete = useMemo(
    () => Object.entries(values).every(([, v]) => v !== '' && !Number.isNaN(+v)),
    [values],
  )
  const abnormal = LIVER_MARKERS.filter((m) => ['high', 'low'].includes(statusOf(m, values[m.key]))).length

  const set = (k, v) => {
    setValues((s) => ({ ...s, [k]: v }))
    setSample(null)
    setAuto((a) => ({ ...a, [k]: false }))
  }

  const readReport = async (file) => {
    const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null
    setReport({ busy: true, preview, name: file.name })
    setError(null)
    setScanning('liver')
    try {
      const r = await api.extractLiverReport(file)
      const filled = {}
      Object.entries(r.values).forEach(([k, v]) => (filled[k] = String(v)))
      setValues((s) => ({ ...s, ...filled, gender: r.values.gender ?? s.gender }))
      setAuto(Object.fromEntries(r.found.map((k) => [k, true])))
      setSample(null)
      setReport({ busy: false, preview, name: file.name, info: r })
    } catch (e) {
      setReport({ busy: false, preview, name: file.name, error: e })
    } finally {
      setScanning(null)
    }
  }
  const pickReportSample = async (s) => {
    try {
      const blob = await fetch(s.file).then((r) => { if (!r.ok) throw new Error(); return r.blob() })
      readReport(new File([blob], s.file.split('/').pop(), { type: blob.type || 'image/png' }))
    } catch {
      setReport({ busy: false, error: { message: `Sample ${s.file} is missing.`, status: 404 } })
    }
  }
  const loadSample = (s, i) => {
    setValues({ ...EMPTY, ...s.values })
    setSample(i)
    setError(null)
    setAuto({})
    setReport(null)
  }

  const analyse = async (e) => {
    e?.preventDefault()
    if (!complete) return
    setBusy(true)
    setError(null)
    setScanning('liver')
    const started = performance.now()
    try {
      const body = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, +v]))
      const r = await api.predictLiver(body)
      // keep the scan animation on screen for at least a moment, it feels intentional
      const wait = Math.max(0, 1100 - (performance.now() - started))
      await new Promise((res) => setTimeout(res, wait))
      setResult(r)
      setRisk(r.probability)
      useStore.getState().setAssistantContext({ page: 'liver', inputs: body, result: r })
      saveRecent('liver', { values, r })
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
      setScanning(null)
    }
  }

  const reset = () => {
    setResult(null)
    setRisk(null)
  }

  return (
    <div className="page">
      <div className="container analysis">
        <div className="stage-caption">
          <span className="eyebrow"><i className="pulse-dot" /> Liver · RFXG classifier</span>
          <RevealLines className="display h2" delay={0.15} lines={['Liver function', 'analysis.']} as="h1" />
          <motion.p className="lead" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5, duration: 1 }}>
            This is a real liver from the Visible Human atlas. After the analysis it glows green, amber or red with the predicted risk.
          </motion.p>
        </div>

        <motion.div className="panel" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 1, ease: EASE, delay: 0.2 }}>
          <span className="panel-accent" />
          <AnimatePresence mode="wait" initial={false}>
            {!result ? (
              <motion.form key="form" onSubmit={analyse}
                initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.5, ease: EASE }}>
                <div className="panel-head">
                  <div>
                    <div className="section-label">Step 1 · Patient & lab values</div>
                    <h2 className="panel-title">Enter a blood panel</h2>
                  </div>
                  <span className={`badge ${abnormal ? 'warn' : 'neutral'}`}>{abnormal} outside range</span>
                </div>

                <ReportUpload report={report} onFile={readReport} onSample={pickReportSample} onClear={() => { setReport(null); setAuto({}) }} />

                <p className="section-label">Or try a sample patient</p>
                <div className="chips" style={{ marginBottom: 22 }}>
                  {samples.map((s, i) => (
                    <button type="button" key={s.name} className={`chip ${sample === i ? 'active' : ''}`} onClick={() => loadSample(s, i)}>
                      {s.name}<span className={`tag ${s.true_label === 'healthy' ? 'ok' : 'bad'}`}>{s.true_label === 'healthy' ? 'healthy' : 'patient'}</span>
                    </button>
                  ))}
                </div>

                <div className="two-col" style={{ marginBottom: 8 }}>
                  <div>
                    <label className="field-label" htmlFor="age">Age (years)</label>
                    <input id="age" className={`num ${auto.age ? 'auto' : ''}`} type="number" min="1" max="110" inputMode="numeric"
                      value={values.age} onChange={(e) => set('age', e.target.value)} placeholder="45" />
                  </div>
                  <div>
                    <span className="field-label">Sex</span>
                    <div className="segment" role="radiogroup" aria-label="Sex">
                      {[[1, 'Male'], [2, 'Female']].map(([v, l]) => (
                        <button type="button" role="radio" aria-checked={values.gender === v} key={v}
                          className={values.gender === v ? 'on' : ''} onClick={() => set('gender', v)}>
                          {values.gender === v && <motion.i layoutId="seg" className="seg-pill" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
                          <span>{l}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  {LIVER_MARKERS.map((m) => {
                    const st = statusOf(m, values[m.key])
                    return (
                      <div className="field-row" key={m.key}>
                        <label htmlFor={m.key}>
                          <div className="field-name">{m.label}</div>
                          <div className="field-meta">normal {m.low}–{m.high} {m.unit}</div>
                        </label>
                        <input id={m.key} className={`num ${st} ${auto[m.key] ? 'auto' : ''} ${report?.info && !auto[m.key] && values[m.key] === '' ? 'missing' : ''}`} type="number" step={m.step} min="0" max={m.max}
                          inputMode="decimal" value={values[m.key]} placeholder="—"
                          onChange={(e) => set(m.key, e.target.value)} />
                        <RangeBar m={m} v={values[m.key]} />
                      </div>
                    )
                  })}
                </div>

                <div style={{ marginTop: 22, display: 'grid', gap: 12 }}>
                  <ApiErrorBox error={error} />
                  <button className="btn btn-primary btn-block" disabled={!complete || busy}>
                    {busy ? 'Scanning…' : complete ? <>Analyse panel <Arrow /></> : 'Fill in every value'}
                  </button>
                </div>
                <Disclaimer />
                <Recent
                  page="liver"
                  onOpen={(it) => { setValues(it.values); setSample(null); setAuto({}); setResult(it.r); setRisk(it.r.probability) }}
                  render={(it) => ({
                    title: it.r.label === 'liver_disease' ? 'Liver disease likely' : 'Healthy pattern',
                    tone: it.r.label === 'liver_disease' ? 'bad' : 'ok',
                    sub: `Risk ${(it.r.probability * 100).toFixed(1)}% · age ${it.values.age} · ALT ${it.values.sgpt} · AST ${it.values.sgot}`,
                  })}
                />
              </motion.form>
            ) : (
              <LiverResult key="result" r={result} values={values} onBack={reset} />
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  )
}

const KEY_LABEL = { age: 'Age', gender: 'Sex', tbil: 'T. bilirubin', dbil: 'D. bilirubin', alkphos: 'ALP', sgpt: 'ALT', sgot: 'AST', tp: 'Total protein', alb: 'Albumin', ag: 'A/G ratio' }

/** Upload a photo / scan / PDF of a lab report; values are read and filled into the form. */
function ReportUpload({ report, onFile, onSample, onClear }) {
  const [over, setOver] = useState(false)
  const pick = (f) => f && (f.type.startsWith('image/') || f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) && onFile(f)
  const info = report?.info
  return (
    <div className="report-box">
      {!report ? (
        <>
          <label
            className={`report-drop interactive ${over ? 'over' : ''}`}
            aria-label="Upload a lab report image or PDF"
            tabIndex={0}
            role="button"
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.querySelector('input')?.click() } }}
            onDragOver={(e) => { e.preventDefault(); setOver(true) }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files?.[0]) }}
          >
            <input type="file" accept="image/*,application/pdf" hidden onChange={(e) => pick(e.target.files?.[0])} />
            <span className="report-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><path d="M14 3v5h5M9 13h6M9 17h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
            </span>
            <span>
              <b>Upload a lab report</b>
              <small>Photo, scan or PDF of a liver function test. Values are read automatically.</small>
            </span>
          </label>
          <div className="report-samples">
            <span className="muted" style={{ fontSize: 12 }}>Try:</span>
            {LIVER_REPORT_SAMPLES.map((s) => (
              <button type="button" key={s.file} className="chip" onClick={() => onSample(s)}>
                <img src={s.file} alt="" className="chip-thumb" /> {s.name}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="report-status">
          <div className="report-thumb">
            {report.preview ? <img src={report.preview} alt="Uploaded report" /> : <span className="mono">PDF</span>}
            {report.busy && <div className="scanline red" />}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            {report.busy && <><b>Reading the report…</b><small>Finding each marker, its value and unit</small></>}
            {report.error && <><b style={{ color: 'var(--bad)' }}>Could not read this report</b><small>{report.error.message}</small></>}
            {info && (
              <>
                <b>{info.found.length} of 10 values found</b>
                <small>{info.engine} · {info.latency_ms} ms{info.notes.length ? ` · ${info.notes.join('; ')}` : ''}</small>
                {info.missing.length > 0 && (
                  <small className="warn-text">Please fill in: {info.missing.map((k) => KEY_LABEL[k]).join(', ')}</small>
                )}
              </>
            )}
          </div>
          {!report.busy && <button type="button" className="btn btn-ghost btn-sm" onClick={onClear}>Change</button>}
        </div>
      )}
    </div>
  )
}

function LiverResult({ r, values, onBack }) {
  const disease = r.label === 'liver_disease'
  const color = disease ? (r.probability > 0.8 ? 'var(--bad)' : 'var(--warn)') : 'var(--ok)'
  const top = r.factors.filter((f) => f.contribution > 0).slice(0, 2).map((f) => f.label.replace(/ \(.*\)/, ''))
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.6, ease: EASE }}>
      <p className="sr-only" role="status">{`Result ready: ${r.label === 'liver_disease' ? 'liver disease likely' : 'healthy pattern'}, risk ${(r.probability * 100).toFixed(1)} percent.`}</p>
      <div className="section-label">Step 2 · Result</div>
      <div className="result-hero" style={{ marginTop: 10 }}>
        <RiskGauge p={r.probability} />
        <div>
          <span className={`badge ${disease ? (r.probability > 0.8 ? 'bad' : 'warn') : 'ok'}`}>{disease ? 'LIVER DISEASE LIKELY' : 'NO LIVER DISEASE DETECTED'}</span>
          <div className="verdict" style={{ color }}>{disease ? 'Pattern consistent with liver disease' : 'Panel looks healthy'}</div>
          <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
            {disease && top.length
              ? `Mainly driven by ${top.join(' and ')}.`
              : `${r.abnormal_count} of 8 markers outside the normal range.`}
          </p>
        </div>
      </div>

      <div className="stat-grid" style={{ marginTop: 22 }}>
        <div className="stat"><b>{fmtPct(r.probability)}</b><span>final (RFXG)</span></div>
        <div className="stat"><b>{fmtPct(r.rf_probability)}</b><span>random forest</span></div>
        <div className="stat"><b>{r.latency_ms} ms</b><span>inference</span></div>
      </div>

      <div className="divider" />
      <p className="section-label">Why the model decided this</p>
      <FactorBars factors={r.factors} />

      <AiExplain context={{ page: 'liver', inputs: values, result: { label: r.label, probability: r.probability, abnormal_count: r.abnormal_count, top_factors: (r.factors || []).slice(0, 5) } }} />
      <div className="divider" />
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <Magnetic><button className="btn btn-ghost btn-sm" onClick={onBack}>← Edit values</button></Magnetic>
        <Magnetic>
          <button className="btn btn-primary btn-sm" onClick={() => liverReport(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, +v])), r, LIVER_MARKERS, aiFor('liver'))}>
            Download report (PDF)
          </button>
        </Magnetic>
      </div>
      <Disclaimer />
    </motion.div>
  )
}
