import { useState } from 'react'
import { LINKS } from '../lib/data'
import { Magnetic, Reveal } from './ui'

// "Developed by" card. Photo: frontend/public/developer.jpg (falls back to initials if missing).
export const DEVELOPER = {
  name: 'Setty Bhavithav',
  role: 'AI / ML Developer',
  degree: 'B.Tech, Computer Science & Engineering (Artificial Intelligence)',
  college: 'Amrita Vishwa Vidyapeetham, Amaravati',
  years: '2023 – 2027',
  photo: '/developer.jpg',
  note: 'Designed and built MediScan end to end: the liver ML model, the knee deep-learning model, the backend, the AI assistant and the 3D interface.',
}

export default function Developer() {
  const [img, setImg] = useState(true)
  const d = DEVELOPER
  return (
    <section className="dev">
      <Reveal>
        <div className="dev-card">
          <div className="dev-photo">
            {img ? <img src={d.photo} alt={d.name} onError={() => setImg(false)} /> : <span>SB</span>}
          </div>
          <div className="dev-body">
            <span className="eyebrow"><i className="pulse-dot" /> Developed by</span>
            <h3>{d.name}</h3>
            <p className="dev-role">{d.role}</p>
            <ul className="dev-edu">
              <li><b>{d.degree}</b></li>
              <li>{d.college} · {d.years}</li>
            </ul>
            <p className="dev-note">{d.note}</p>
            <div className="dev-links">
              <Magnetic><a className="btn btn-primary btn-sm" href={LINKS.portfolio} target="_blank" rel="noreferrer">Portfolio ↗</a></Magnetic>
              <Magnetic><a className="btn btn-ghost btn-sm" href={LINKS.linkedin} target="_blank" rel="noreferrer">LinkedIn ↗</a></Magnetic>
              <Magnetic><a className="btn btn-ghost btn-sm" href={LINKS.github} target="_blank" rel="noreferrer">GitHub ↗</a></Magnetic>
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  )
}
