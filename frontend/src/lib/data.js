// Static content used when the backend has not answered yet (or is offline).
// Live values from /api/liver/info and /api/knee/info replace these.

export const LIVER_MARKERS = [
  { key: 'tbil', label: 'Total Bilirubin', short: 'T. Bil', unit: 'mg/dL', low: 0.1, high: 1.2, step: 0.1, max: 75 },
  { key: 'dbil', label: 'Direct Bilirubin', short: 'D. Bil', unit: 'mg/dL', low: 0.0, high: 0.3, step: 0.1, max: 20 },
  { key: 'alkphos', label: 'Alkaline Phosphatase', short: 'ALP', unit: 'IU/L', low: 44, high: 147, step: 1, max: 2200 },
  { key: 'sgpt', label: 'ALT (SGPT)', short: 'ALT', unit: 'U/L', low: 7, high: 56, step: 1, max: 2000 },
  { key: 'sgot', label: 'AST (SGOT)', short: 'AST', unit: 'U/L', low: 10, high: 40, step: 1, max: 5000 },
  { key: 'tp', label: 'Total Proteins', short: 'TP', unit: 'g/dL', low: 6.0, high: 8.3, step: 0.1, max: 12 },
  { key: 'alb', label: 'Albumin', short: 'ALB', unit: 'g/dL', low: 3.5, high: 5.0, step: 0.1, max: 6 },
  { key: 'ag', label: 'A/G Ratio', short: 'A/G', unit: 'ratio', low: 1.1, high: 2.5, step: 0.01, max: 3 },
]

export const LIVER_SAMPLES = [
  { name: 'Elevated enzymes', true_label: 'liver_disease',
    values: { age: 60, gender: 1, tbil: 4.0, dbil: 1.9, alkphos: 238, sgpt: 119, sgot: 350, tp: 7.1, alb: 3.3, ag: 0.8 } },
  { name: 'High ALP, normal bilirubin', true_label: 'liver_disease',
    values: { age: 55, gender: 1, tbil: 0.7, dbil: 0.2, alkphos: 290, sgpt: 53, sgot: 58, tp: 6.8, alb: 3.4, ag: 1.0 } },
  { name: 'Normal panel', true_label: 'healthy',
    values: { age: 28, gender: 1, tbil: 0.6, dbil: 0.1, alkphos: 177, sgpt: 36, sgot: 29, tp: 6.9, alb: 4.1, ag: 1.4 } },
]

export const LIVER_REPORT_SAMPLES = [
  { name: 'Abnormal LFT', file: '/samples/lab-report-abnormal.png' },
  { name: 'Normal LFT', file: '/samples/lab-report-normal.png' },
]

export const KNEE_SAMPLES = [
  { name: 'Healthy', file: '/samples/knee-healthy.png', note: 'KL 0' },
  { name: 'Moderate', file: '/samples/knee-moderate-kl2.png', note: 'KL 2' },
  { name: 'Severe', file: '/samples/knee-severe.png', note: 'KL 4' },
]

export const KNEE_GRADES = {
  Healthy: {
    color: 'var(--ok)',
    text: 'No clear signs of osteoarthritis. The joint space looks preserved and the bone edges are smooth.',
  },
  Moderate: {
    color: 'var(--warn)',
    text: 'Signs of osteoarthritis: possible joint-space narrowing and small bony spurs (osteophytes) at the joint edges.',
  },
  Severe: {
    color: 'var(--bad)',
    text: 'Advanced osteoarthritis: marked joint-space narrowing, large osteophytes and changes in the bone under the cartilage.',
  },
}

export const KNEE_METRICS = {
  accuracy: 95.17, ci: [94.02, 96.2], qwk: 0.922, auc: 0.996, sensitivity: 95.0, specificity: 96.51,
  staticAccuracy: 93.12, testImages: 1656, params: '263.9M',
}

export const LINKS = {
  github: 'https://github.com/SettyBhavithav',
  linkedin: 'https://linkedin.com/in/setty-bhavithav-690452262',
  portfolio: 'https://my-portfolio-five-murex-93.vercel.app',
}
