// Printable report: opens a clean A4 page in a new tab and starts the print dialog
// ("Save as PDF" in the dialog gives a PDF file).

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

const STYLE = `
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { font-family: Inter, -apple-system, Segoe UI, Roboto, sans-serif; color: #0e1b33; margin: 0; font-size: 12.5px; line-height: 1.5; }
  header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #e5243b; padding-bottom: 10px; margin-bottom: 18px; }
  .brand { display: flex; align-items: center; gap: 10px; font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
  .cross { width: 28px; height: 28px; border-radius: 8px; background: #e5243b; position: relative; }
  .cross::before, .cross::after { content: ''; position: absolute; background: #fff; border-radius: 1px; }
  .cross::before { left: 11px; top: 6px; width: 6px; height: 16px; }
  .cross::after { left: 6px; top: 11px; width: 16px; height: 6px; }
  .meta { text-align: right; color: #44506a; font-size: 11px; }
  h1 { font-size: 22px; margin: 0 0 4px; letter-spacing: -0.02em; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.1em; color: #8691a8; margin: 22px 0 8px; }
  .verdict { display: flex; gap: 18px; align-items: center; padding: 14px 16px; border-radius: 12px; background: #fdf3f0; border: 1px solid #f3d9d3; }
  .big { font-size: 34px; font-weight: 800; letter-spacing: -0.03em; }
  .pill { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 10.5px; font-weight: 600; letter-spacing: 0.04em; }
  .ok { background: #e7f6ec; color: #16a34a; } .warn { background: #fff4dc; color: #b45309; } .bad { background: #fdeaea; color: #dc2626; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 7px 8px; border-bottom: 1px solid #eceff4; }
  th { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.06em; color: #8691a8; font-weight: 600; }
  td.num { font-family: 'JetBrains Mono', Consolas, monospace; text-align: right; }
  .bar { height: 8px; border-radius: 4px; }
  .imgs { display: flex; gap: 12px; }
  .imgs figure { margin: 0; flex: 1; }
  .imgs img { width: 100%; border-radius: 10px; }
  .imgs figcaption { font-size: 10.5px; color: #8691a8; margin-top: 4px; }
  .muted { color: #44506a; }
  .ai { page-break-inside: avoid; }
  .ai-lead { font-size: 13px; margin: 0 0 6px; }
  .ai-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px; }
  .ai-card { border: 1px solid #eceff4; border-radius: 10px; padding: 10px 12px; background: #fdf8f5; page-break-inside: avoid; }
  .ai-card h3 { font-size: 12px; margin: 0 0 5px; }
  .ai-card ul { margin: 0; padding-left: 16px; } .ai-card p, .ai-card li { margin: 0; }
  .ai-urgent { margin-top: 10px; padding: 9px 12px; border-radius: 10px; background: #fdeaea; color: #8b1a1a; }
  .ai-doctor { margin-top: 8px; padding: 9px 12px; border-radius: 10px; background: #e3f6f5; color: #0b5352; }
  footer { margin-top: 26px; padding-top: 10px; border-top: 1px solid #eceff4; font-size: 10.5px; color: #8691a8; }
`

// the AI explanation card (if it finished loading) as a printable section
function aiSection(ai) {
  if (!ai) return ''
  const list = (a) => (Array.isArray(a) ? `<ul>${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p>${esc(a)}</p>`)
  const card = (t, v) => (v && (!Array.isArray(v) || v.length) ? `<div class="ai-card"><h3>${t}</h3>${list(v)}</div>` : '')
  return `<div class="ai"><h2>AI explanation</h2>
    <p class="ai-lead"><b>${esc(ai.headline)}</b></p><p class="muted" style="margin:0">${esc(ai.meaning)}</p>
    <div class="ai-grid">${card('Possible issue', ai.possible_issue)}${card('Common symptoms', ai.symptoms)}
    ${card('How doctors usually manage it', ai.treatment)}${card('What you can do', ai.suggestions)}</div>
    ${ai.urgent ? `<div class="ai-urgent"><b>Seek urgent care if:</b> ${esc(ai.urgent)}</div>` : ''}
    <div class="ai-doctor"><b>Please consult a doctor in person.</b> ${esc(ai.doctor)} This explanation is AI-generated and can be wrong.</div></div>`
}

function open(title, body) {
  const w = window.open('', '_blank')
  if (!w) {
    alert('Please allow pop-ups for this site to download the report.')
    return
  }
  const when = new Date().toLocaleString()
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLE}</style></head><body>
    <header>
      <div class="brand"><span class="cross"></span> MediScan AI</div>
      <div class="meta">${esc(title)}<br>Generated ${esc(when)}</div>
    </header>
    ${body}
    <footer>Research demo by Setty Bhavithav. Not a medical device and not medical advice; always consult a qualified doctor.
    3D anatomy in the app: Human Reference Atlas (HuBMAP/NIH), CC BY 4.0.</footer>
    <script>window.onload = () => setTimeout(() => window.print(), 300)</script>
  </body></html>`)
  w.document.close()
}

export function liverReport(values, r, markers, ai) {
  const disease = r.label === 'liver_disease'
  const tone = disease ? (r.probability > 0.8 ? 'bad' : 'warn') : 'ok'
  const rows = markers.map((m) => {
    const v = values[m.key]
    const st = v < m.low ? 'low' : v > m.high ? 'high' : 'normal'
    return `<tr><td>${esc(m.label)}</td><td class="num">${esc(v)}</td><td>${esc(m.unit)}</td><td class="num">${m.low}–${m.high}</td>
      <td><span class="pill ${st === 'normal' ? 'ok' : 'warn'}">${st.toUpperCase()}</span></td></tr>`
  }).join('')
  const max = Math.max(...r.factors.map((f) => Math.abs(f.contribution)), 0.01)
  const factors = r.factors.slice(0, 8).map((f) => {
    const w = Math.round((Math.abs(f.contribution) / max) * 100)
    const col = f.contribution >= 0 ? '#dc2626' : '#16a34a'
    return `<tr><td>${esc(f.label)}</td><td style="width:55%"><div class="bar" style="width:${w}%;background:${col}"></div></td>
      <td class="num">${f.contribution >= 0 ? '+' : ''}${(f.contribution * 100).toFixed(1)}</td></tr>`
  }).join('')
  open('Liver function analysis', `
    <h1>Liver function analysis</h1>
    <div class="muted">Patient: ${values.gender === 1 ? 'Male' : 'Female'}, ${esc(values.age)} years</div>
    <h2>Result</h2>
    <div class="verdict">
      <div class="big">${r.probability > 0.999 ? '&gt;99.9' : (r.probability * 100).toFixed(1)}%</div>
      <div><span class="pill ${tone}">${disease ? 'LIVER DISEASE LIKELY' : 'NO LIVER DISEASE DETECTED'}</span>
      <div style="margin-top:6px">Probability of liver disease from the RFXG model (Random Forest → XGBoost). ${r.abnormal_count} of 8 markers outside the reference range.</div></div>
    </div>
    <h2>Lab values</h2>
    <table><tr><th>Marker</th><th style="text-align:right">Value</th><th>Unit</th><th style="text-align:right">Reference</th><th>Status</th></tr>${rows}</table>
    <h2>Why the model decided this</h2>
    <table><tr><th>Marker</th><th>Influence (red = toward disease, green = toward healthy)</th><th style="text-align:right">pts</th></tr>${factors}</table>
    ${aiSection(ai)}
  `)
}

export function kneeReport(r, ai) {
  const tone = r.label === 'Healthy' ? 'ok' : r.label === 'Moderate' ? 'warn' : 'bad'
  const probs = r.probabilities.map((p) => {
    const col = p.label === 'Healthy' ? '#16a34a' : p.label === 'Moderate' ? '#f59e0b' : '#dc2626'
    return `<tr><td>${esc(p.label)} <span style="color:#8691a8">(${esc(p.kl_range)})</span></td>
      <td style="width:55%"><div class="bar" style="width:${(p.p * 100).toFixed(1)}%;background:${col}"></div></td>
      <td class="num">${(p.p * 100).toFixed(1)}%</td></tr>`
  }).join('')
  open('Knee X-ray grading', `
    <h1>Knee osteoarthritis grading</h1>
    <h2>Result</h2>
    <div class="verdict">
      <div class="big">${esc(r.label)}</div>
      <div><span class="pill ${tone}">${esc(r.kl_range)}</span>
      <div style="margin-top:6px">Confidence ${(r.confidence * 100).toFixed(1)}% · ConvNeXt + Swin + DINO fusion network · ${r.tta_views} augmented views averaged.</div></div>
    </div>
    <h2>Images</h2>
    <div class="imgs">
      <figure><img src="${r.image}"><figcaption>Input X-ray (384×384)</figcaption></figure>
      <figure><img src="${r.gradcam}"><figcaption>Grad-CAM: warm colours = regions that drove the prediction</figcaption></figure>
    </div>
    <h2>Class probabilities</h2>
    <table>${probs}</table>
    ${aiSection(ai)}
  `)
}
