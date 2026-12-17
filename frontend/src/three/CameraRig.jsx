import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useStore } from '../store'
import { KNEE_POS, LIVER_POS } from './atlas'

// Every "shot" is a camera position + a point to look at.
// On desktop the organ sits on the left so the glass panel on the right never covers it.
function shots(mobile) {
  const m = mobile ? 0 : 1
  const v = (x, y, z) => new THREE.Vector3(x, y, z)
  const liverT = LIVER_POS.clone().add(v(0.19 * m, mobile ? -0.08 : 0.035, 0))
  const kneeT = KNEE_POS.clone().add(v(0.2 * m, mobile ? -0.12 : 0.07, 0))
  return {
    // home scroll keyframes
    hero: { pos: v(mobile ? 0 : -0.55, 1.05, mobile ? 5.6 : 4.4), target: v(mobile ? 0 : -0.55, 0.92, 0) },
    homeLiver: { pos: LIVER_POS.clone().add(v(0.3 * m - 0.05, 0.06, mobile ? 1.5 : 0.95)), target: LIVER_POS.clone().add(v(0.17 * m, 0, 0)) },
    homeKnee: { pos: KNEE_POS.clone().add(v(-0.32 * m, 0.08, mobile ? 1.8 : 1.15)), target: KNEE_POS.clone().add(v(-0.2 * m, 0.02, 0)) },
    outro: { pos: v(0, 1.25, mobile ? 6.2 : 4.8), target: v(0, 0.88, 0) },
    // pages
    liver: { pos: liverT.clone().add(v(0, 0.05, mobile ? 1.45 : 1.05)), target: liverT },
    knee: { pos: kneeT.clone().add(v(0, 0.06, mobile ? 1.6 : 1.05)), target: kneeT },
    about: { pos: v(mobile ? 0.6 : 2.2, 1.35, mobile ? 5.6 : 3.4), target: v(mobile ? 0 : 0.35, 0.9, 0) },
    intro: { pos: v(0, 2.6, 9), target: v(0, 0.9, 0) },
  }
}

const ease = (t) => t * t * (3 - 2 * t)
const goalPos = new THREE.Vector3()
const goalTarget = new THREE.Vector3()

function homeShot(s, p, out) {
  // p: 0..1 page scroll. 4 keyframes spread over the scroll.
  const keys = [s.hero, s.homeLiver, s.homeKnee, s.outro]
  const stops = [0, 0.3, 0.6, 0.92]
  let i = 0
  while (i < stops.length - 2 && p > stops[i + 1]) i++
  const local = ease(THREE.MathUtils.clamp((p - stops[i]) / (stops[i + 1] - stops[i]), 0, 1))
  out.pos.lerpVectors(keys[i].pos, keys[i + 1].pos, local)
  out.target.lerpVectors(keys[i].target, keys[i + 1].target, local)
}

export default function CameraRig() {
  const size = useThree((s) => s.size)
  const look = useRef(new THREE.Vector3(0, 0.9, 0))
  const shot = useRef({ pos: new THREE.Vector3(), target: new THREE.Vector3() })
  const cache = useRef(null)
  const reduced = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useFrame((state, dt) => {
    const { view, scroll, introDone } = useStore.getState()
    const mobile = size.width < 900
    if (!cache.current || cache.current.mobile !== mobile) cache.current = { mobile, s: shots(mobile) }
    const s = cache.current.s
    const cur = shot.current

    if (!introDone) {
      cur.pos.copy(s.intro.pos)
      cur.target.copy(s.intro.target)
    } else if (view === 'home') {
      homeShot(s, scroll, cur)
    } else {
      cur.pos.copy(s[view].pos)
      cur.target.copy(s[view].target)
    }

    goalPos.copy(cur.pos)
    goalTarget.copy(cur.target)

    // subtle parallax from the mouse, scaled by distance so close-ups stay steady
    if (!mobile && !reduced.current) {
      const d = goalPos.distanceTo(goalTarget)
      goalPos.x += state.pointer.x * 0.06 * d
      goalPos.y += state.pointer.y * 0.035 * d
    }

    // slower, cinematic move into the first shot; snappier afterwards
    const lambda = reduced.current ? 12 : view === 'home' ? 3.2 : 2.4
    const k = 1 - Math.exp(-lambda * Math.min(dt, 0.05))
    state.camera.position.lerp(goalPos, k)
    look.current.lerp(goalTarget, k)
    state.camera.lookAt(look.current)
  })

  return null
}
