import * as THREE from 'three'

// 3D anatomy: Human Reference Atlas (HuBMAP / NIH), built from the Visible Human Male.
// CC BY 4.0. All models share one coordinate system (metres, y up, body facing +z),
// so the liver and knees load exactly where they belong inside the skin.
export const MODELS = {
  skin: '/models/skin.glb',
  liver: '/models/liver.glb',
  kneeR: '/models/knee-r.glb',
  kneeL: '/models/knee-l.glb',
}

import { BODY_OFFSET, KNEE_XYZ, LIVER_XYZ } from './points'
export { BODY_OFFSET }

// Patient's right = viewer's left (-x). Both organs analysed are on that side.
export const LIVER_POS = new THREE.Vector3(...LIVER_XYZ)
export const KNEE_POS = new THREE.Vector3(...KNEE_XYZ)

export const PALETTE = {
  red: new THREE.Color('#e5243b'),
  teal: new THREE.Color('#0ea5a4'),
  navy: new THREE.Color('#0e1b33'),
  ok: new THREE.Color('#16a34a'),
  warn: new THREE.Color('#f59e0b'),
  bad: new THREE.Color('#dc2626'),
}

export function circleGeometry(radius, segments = 128) {
  const pts = []
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius))
  }
  return new THREE.BufferGeometry().setFromPoints(pts)
}

export const damp = (a, b, lambda, dt) => THREE.MathUtils.damp(a, b, lambda, dt)
