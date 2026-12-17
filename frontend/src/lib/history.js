// Last few analyses, kept only in this browser (localStorage). Nothing is uploaded anywhere.
const KEY = (page) => `mediscan:recent:${page}`
const MAX = 5

export function loadRecent(page) {
  try { return JSON.parse(localStorage.getItem(KEY(page)) || '[]') } catch { return [] }
}

export function saveRecent(page, entry) {
  const list = [{ ...entry, id: Date.now(), at: new Date().toISOString() }, ...loadRecent(page)].slice(0, MAX)
  for (let n = list.length; n > 0; n--) {
    try { localStorage.setItem(KEY(page), JSON.stringify(list.slice(0, n))); break } catch { /* storage full: keep fewer */ }
  }
  window.dispatchEvent(new CustomEvent('mediscan:recent', { detail: page }))
}

export function clearRecent(page) {
  try { localStorage.removeItem(KEY(page)) } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('mediscan:recent', { detail: page }))
}

// shrink a base64 image so history stays small (~10-20 KB per picture)
export function shrink(dataUrl, size = 220) {
  return new Promise((resolve) => {
    if (!dataUrl) return resolve(null)
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      const k = size / Math.max(img.width, img.height)
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      resolve(c.toDataURL('image/jpeg', 0.78))
    }
    img.onerror = () => resolve(null)
    img.src = dataUrl
  })
}

export function when(iso) {
  const d = new Date(iso), s = (Date.now() - d) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return d.toLocaleDateString()
}
