import Developer from '../components/Developer'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Arrow, Disclaimer, Magnetic, Reveal, RevealLines } from '../components/ui'
import { api } from '../lib/api'
import { KNEE_METRICS, LINKS } from '../lib/data'

export default function About() {
  const [liver, setLiver] = useState(null)
  useEffect(() => {
    api.liverInfo().then((i) => i.ready && setLiver(i)).catch(() => {})
  }, [])
  const lm = liver?.metrics?.test_rfxg

  return (
    <div className="page">
      <div className="container">
        <span className="eyebrow"><i className="pulse-dot" /> Models & validation</span>
        <RevealLines className="display h2" delay={0.15} as="h1" lines={['What is under', 'the hood.']} />
        <Reveal delay={0.3}>
          <p className="lead" style={{ marginTop: 20 }}>
            Honest numbers, how they were measured, and what the models cannot do.
          </p>
        </Reveal>

        <div className="about-grid">
          <Reveal delay={0.1}>
            <div className="panel">
              <span className="eyebrow">01 · Liver</span>
              <h2 className="panel-title" style={{ marginTop: 12 }}>RFXG classifier</h2>
              <p className="muted" style={{ fontSize: 14 }}>
                Random Forest (300 trees, 18 features: 10 lab/demographic values + 8 abnormal-range flags)
                whose probability is calibrated by a shallow XGBoost model trained on out-of-fold predictions.
              </p>
              <div className="metric-row">
                <div className="stat"><b>{lm ? `${lm.accuracy}%` : '≈99.5%'}</b><span>accuracy</span></div>
                <div className="stat"><b>{lm ? lm.recall_sensitivity : '—'}</b><span>sensitivity</span></div>
                <div className="stat"><b>{lm ? lm.specificity : '—'}</b><span>specificity</span></div>
                <div className="stat"><b>{lm ? lm.roc_auc : '—'}</b><span>ROC-AUC</span></div>
              </div>
              <dl className="kv">
                <dt>Dataset</dt><dd>Extended Indian Liver Patient Dataset, {liver ? `${liver.data.rows_raw.toLocaleString()} rows → ${liver.data.rows_unique.toLocaleString()} unique` : '43,278 rows → 21,690 unique'}</dd>
                <dt>Split</dt><dd>Duplicates removed first, then stratified 80/20; 5-fold CV {liver ? `${liver.metrics.cv5_accuracy_mean}% ± ${liver.metrics.cv5_accuracy_std}` : 'on the training split'}</dd>
                <dt>Explanation</dt><dd>Exact per-tree contribution of each marker along the decision path</dd>
                <dt>Label</dt><dd>Result 0 in the CSV = liver patient (original ILPD coding 1 → 0)</dd>
              </dl>
            </div>
          </Reveal>

          <Reveal delay={0.2}>
            <div className="panel">
              <span className="eyebrow teal">02 · Knee</span>
              <h2 className="panel-title" style={{ marginTop: 12 }}>Tri-backbone fusion network</h2>
              <p className="muted" style={{ fontSize: 14 }}>
                ConvNeXt-Base, Swin-Base and DINO ViT-B/16 extract features from a 384×384 X-ray; an MLP
                fusion head classifies Healthy (KL 0–1), Moderate (KL 2–3) or Severe (KL 4).
              </p>
              <div className="metric-row">
                <div className="stat"><b>{KNEE_METRICS.accuracy}%</b><span>accuracy (TTA×4)</span></div>
                <div className="stat"><b>{KNEE_METRICS.qwk}</b><span>QWK</span></div>
                <div className="stat"><b>{KNEE_METRICS.auc}</b><span>macro AUC</span></div>
                <div className="stat"><b>0</b><span>severe→healthy errors</span></div>
              </div>
              <dl className="kv">
                <dt>Test set</dt><dd>{KNEE_METRICS.testImages.toLocaleString()} images, patient-level split (no patient in both train and test)</dd>
                <dt>95% CI</dt><dd>{KNEE_METRICS.ci[0]}–{KNEE_METRICS.ci[1]}% (patient-level bootstrap, 1,000 resamples)</dd>
                <dt>Without TTA</dt><dd>{KNEE_METRICS.staticAccuracy}% accuracy, single pass</dd>
                <dt>Size</dt><dd>{KNEE_METRICS.params} parameters · Grad-CAM on the ConvNeXt branch</dd>
              </dl>
            </div>
          </Reveal>

          <Reveal delay={0.1}>
            <div className="panel">
              <span className="eyebrow">Limitations</span>
              <ul className="notes" style={{ marginTop: 14 }}>
                <li>The liver dataset is an extended, partly synthetic version of the 583-patient ILPD. Very high accuracy here does not mean the same on real hospital data.</li>
                <li>The knee model was trained on one public cohort and expects a standing AP knee X-ray. Other views or scanners may reduce accuracy.</li>
                <li>Grad-CAM shows where one branch looked, not a medical explanation.</li>
                <li>Neither model has clinical approval. This is a learning and portfolio project.</li>
              </ul>
            </div>
          </Reveal>

          <Reveal delay={0.2}>
            <div className="panel">
              <span className="eyebrow">Stack</span>
              <div className="stack" style={{ margin: '14px 0 20px' }}>
                {['React 19', 'React Three Fiber', 'Three.js', 'GLSL shaders', 'Framer Motion', 'Lenis', 'FastAPI', 'PyTorch', 'timm', 'scikit-learn', 'XGBoost'].map((t) => (
                  <span className="chip" key={t}>{t}</span>
                ))}
              </div>
              <p className="muted" style={{ fontSize: 14 }}>
                3D anatomy: Human Reference Atlas 3D reference organs (HuBMAP / NIH), built from the Visible Human Male dataset of the U.S. National Library of Medicine. Licensed CC BY 4.0. Materials, x-ray skin shader and disease animations are custom.
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 18 }}>
                <Magnetic><a className="btn btn-primary btn-sm" href={LINKS.github} target="_blank" rel="noreferrer">GitHub <Arrow /></a></Magnetic>
                <Magnetic><a className="btn btn-ghost btn-sm" href={LINKS.linkedin} target="_blank" rel="noreferrer">LinkedIn</a></Magnetic>
                <Magnetic><Link className="btn btn-ghost btn-sm" to="/liver">Try it</Link></Magnetic>
              </div>
            </div>
          </Reveal>
        </div>
        <Disclaimer />
        <Developer />
      </div>
    </div>
  )
}
