// Small fetch wrapper for the FastAPI backend.
// Locally VITE_API_URL is empty and Vite forwards /api to http://127.0.0.1:8000.
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

// If a request is slow (e.g. the hosted server is waking up), tell the UI so it can show a friendly note.
// Health checks and long-running jobs (knee analysis, report reading, AI writing) are excluded.
let slowCount = 0
function watchSlow(after = 4000) {
  let flagged = false
  const t = setTimeout(() => {
    flagged = true
    slowCount++
    window.dispatchEvent(new CustomEvent('mediscan:slow', { detail: slowCount }))
  }, after)
  return () => {
    clearTimeout(t)
    if (flagged) {
      slowCount--
      window.dispatchEvent(new CustomEvent('mediscan:slow', { detail: slowCount }))
    }
  }
}

async function request(path, options = {}, timeoutMs = 60000, slowAfter = 4000) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  const done = slowAfter ? watchSlow(slowAfter) : () => {}
  try {
    const res = await fetch(BASE + path, { ...options, signal: ctrl.signal })
    const isJson = res.headers.get('content-type')?.includes('application/json')
    const body = isJson ? await res.json() : await res.text()
    if (!res.ok) {
      let msg = typeof body === 'string' ? body : body?.detail
      if (Array.isArray(msg)) msg = msg.map((d) => `${d.loc?.slice(-1)[0]}: ${d.msg}`).join(' · ')
      throw new ApiError(msg || `Request failed (${res.status})`, res.status)
    }
    return body
  } catch (e) {
    if (e instanceof ApiError) throw e
    if (e.name === 'AbortError') throw new ApiError('The server took too long to answer.', 0)
    throw new ApiError((BASE ? 'Cannot reach the MediScan server right now. Please try again in a moment.' : 'Cannot reach the backend. Is it running on port 8000?'), 0)
  } finally {
    clearTimeout(timer)
    done()
  }
}

// streams the assistant's answer: calls onDelta(textPiece) as it arrives, resolves with the full text
async function streamText(path, payload, onDelta, timeoutMs = 45000) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  let res
  const slowDone = watchSlow(6000)
  try {
    res = await fetch(BASE + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: ctrl.signal,
    })
  } catch (e) {
    clearTimeout(timer)
    throw new ApiError(e.name === 'AbortError' ? 'The server took too long to answer.' : (BASE ? 'Cannot reach the MediScan server right now. Please try again in a moment.' : 'Cannot reach the backend. Is it running on port 8000?'), 0)
  } finally {
    slowDone()
  }
  if (!res.ok) {
    clearTimeout(timer)
    let msg = `Request failed (${res.status})`
    try { msg = (await res.json()).detail || msg } catch { /* not json */ }
    throw new ApiError(msg, res.status)
  }
  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let full = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      const piece = dec.decode(value, { stream: true })
      if (piece) { full += piece; onDelta(piece) }
    }
  } finally {
    clearTimeout(timer)
  }
  return full
}

export const api = {
  chatStream: (messages, context, onDelta) => streamText('/api/assistant/stream', { messages, context }, onDelta),
  health: () => request('/api/health', {}, 5000, 0),
  // one early ping on page load: wakes a sleeping server and shows the notice if it is slow
  warm: () => request('/api/health', {}, 90000, 3000),
  liverInfo: () => request('/api/liver/info', {}, 8000),
  kneeInfo: () => request('/api/knee/info', {}, 8000),
  predictLiver: (values) =>
    request('/api/liver/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    }),
  extractLiverReport: (file) => {
    const form = new FormData()
    form.append('file', file)
    return request('/api/liver/extract', { method: 'POST', body: form }, 90000, 15000)
  },
  chat: (messages, context) =>
    request('/api/assistant/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, context }),
    }, 45000, 12000),
  explain: (context) =>
    request('/api/assistant/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ context }),
    }, 60000, 15000),
  predictKnee: (file, tta = true) => {
    const form = new FormData()
    form.append('file', file)
    return request(`/api/knee/predict?tta=${tta}`, { method: 'POST', body: form }, 120000, 12000)
  },
}
