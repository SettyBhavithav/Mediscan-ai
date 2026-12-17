import { useEffect, useState } from 'react'
import { clearRecent, loadRecent, when } from '../lib/history'

// "Recent analyses" list under the form; click one to open it again.
export default function Recent({ page, onOpen, render }) {
  const [items, setItems] = useState(() => loadRecent(page))
  useEffect(() => {
    const on = (e) => e.detail === page && setItems(loadRecent(page))
    window.addEventListener('mediscan:recent', on)
    return () => window.removeEventListener('mediscan:recent', on)
  }, [page])
  if (!items.length) return null
  return (
    <section className="recent" aria-label="Recent analyses">
      <div className="recent-head">
        <p className="section-label" style={{ margin: 0 }}>Recent analyses</p>
        <button className="recent-clear" onClick={() => clearRecent(page)}>Clear</button>
      </div>
      <ul>
        {items.map((it) => {
          const v = render(it)
          return (
            <li key={it.id}>
              <button className="recent-item" onClick={() => onOpen(it)}>
                {v.thumb && <img src={v.thumb} alt="" />}
                <span className="recent-main"><b className={v.tone}>{v.title}</b><small>{v.sub}</small></span>
                <span className="recent-when">{when(it.at)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="recent-note">Saved only in this browser.</p>
    </section>
  )
}
