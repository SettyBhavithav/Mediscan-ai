import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useStore } from '../store'
import { LABELS } from './labels'

const p = new THREE.Vector3()
const toCam = new THREE.Vector3()
const dir = new THREE.Vector3()
const GAP = 56      // minimum vertical distance between two labels on the same side (px)
const REACH = 78    // horizontal distance from the dot to the label (px)

/**
 * Every frame: project each anchor to screen pixels, place its label beside it,
 * push labels apart so they never overlap, and aim the leader line from the
 * dot to its label. Styles are written directly (no React re-render per frame).
 */
export default function LabelProjector() {
  useFrame(({ camera, size }) => {
    const { view } = useStore.getState()
    const list = LABELS[view] || []
    camera.getWorldDirection(dir)
    const items = []
    for (const l of list) {
      const el = document.querySelector(`[data-callout="${l.id}"]`)
      if (!el) continue
      p.fromArray(l.pos).project(camera)
      const behind = toCam.fromArray(l.pos).sub(camera.position).dot(dir) < 0
      const off = behind || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05
      const x = (p.x * 0.5 + 0.5) * size.width
      const y = (-p.y * 0.5 + 0.5) * size.height
      items.push({ el, l, x, y, ly: y + (l.dy || 0), off })
    }

    // resolve overlaps separately for labels on the left and on the right
    for (const side of ['left', 'right']) {
      const group = items.filter((i) => i.l.side === side && !i.off).sort((a, b) => a.ly - b.ly)
      for (let k = 1; k < group.length; k++) {
        if (group[k].ly - group[k - 1].ly < GAP) group[k].ly = group[k - 1].ly + GAP
      }
      // if the stack drifted down, shift it back up so it stays centred on its anchors
      if (group.length > 1) {
        const wanted = group.reduce((s, i) => s + i.y + (i.l.dy || 0), 0) / group.length
        const got = group.reduce((s, i) => s + i.ly, 0) / group.length
        group.forEach((i) => (i.ly -= (got - wanted) * 0.5))
      }
    }

    for (const { el, l, x, y, ly, off } of items) {
      const ox = l.side === 'right' ? REACH : -REACH
      const oy = ly - y
      const len = Math.hypot(ox, oy) - 6
      const ang = Math.atan2(oy, ox)
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`
      el.style.visibility = off ? 'hidden' : 'visible'
      el.style.setProperty('--oy', `${oy}px`)
      el.style.setProperty('--len', `${len}px`)
      el.style.setProperty('--ang', `${ang}rad`)
    }
  })
  return null
}
