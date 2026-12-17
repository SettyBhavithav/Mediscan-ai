import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useStore } from '../store'
import { circleGeometry, damp, KNEE_POS, LIVER_POS, PALETTE } from './atlas'

/** Soft contact shadow + scanner rings on the floor. */
export function Floor() {
  const { shadowTex, lines, mats, arc } = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')
    const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128)
    grd.addColorStop(0, 'rgba(14,27,51,0.28)')
    grd.addColorStop(0.45, 'rgba(14,27,51,0.08)')
    grd.addColorStop(1, 'rgba(14,27,51,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 256, 256)
    const shadowTex = new THREE.CanvasTexture(c)

    const mats = [0.14, 0.1, 0.07, 0.05].map((o) => new THREE.LineBasicMaterial({
      color: PALETTE.navy, transparent: true, opacity: 0, depthWrite: false, userData: { o },
    }))
    const lines = [0.34, 0.5, 0.68, 0.92].map((r, i) => new THREE.Line(circleGeometry(r), mats[i]))
    const pts = []
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 0.5
      pts.push(new THREE.Vector3(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5))
    }
    const arcMat = new THREE.LineBasicMaterial({ color: PALETTE.red, transparent: true, opacity: 0, depthWrite: false, userData: { o: 0.85 } })
    mats.push(arcMat)
    const arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), arcMat)
    return { shadowTex, lines, mats, arc }
  }, [])
  const shadow = useRef()

  useFrame((state, dt) => {
    const { introDone, view } = useStore.getState()
    const k = !introDone ? 0 : view === 'home' || view === 'about' ? 1 : 0.4
    mats.forEach((m) => (m.opacity = damp(m.opacity, m.userData.o * k, 2, dt)))
    if (shadow.current) shadow.current.material.opacity = damp(shadow.current.material.opacity, introDone ? 1 : 0, 2, dt)
    arc.rotation.y = state.clock.elapsedTime * 0.45
  })

  return (
    <group position={[0, 0.001, 0]}>
      <mesh ref={shadow} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.5, 1.5]} />
        <meshBasicMaterial map={shadowTex} transparent opacity={0} depthWrite={false} />
      </mesh>
      {lines.map((l, i) => <primitive key={i} object={l} />)}
      <primitive object={arc} />
    </group>
  )
}

/** Pulsing target rings on the organs (home page). Click = open that analysis. */
export function Hotspots() {
  return (
    <>
      <Hotspot organ="liver" position={LIVER_POS} color={PALETTE.red} />
      <Hotspot organ="knee" position={KNEE_POS} color={PALETTE.teal} />
    </>
  )
}

function Hotspot({ organ, position, color }) {
  const ref = useRef()
  const ring = useRef()
  const { geo, dot, mat } = useMemo(() => ({
    geo: new THREE.RingGeometry(0.062, 0.067, 64),
    dot: new THREE.RingGeometry(0, 0.008, 32),
    mat: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, depthTest: false }),
  }), [color])

  const active = () => {
    const { view, introDone, scroll } = useStore.getState()
    return introDone && view === 'home' && scroll < 0.08
  }

  useFrame((state, dt) => {
    const hot = useStore.getState().hovered === organ
    mat.opacity = damp(mat.opacity, active() ? (hot ? 1 : 0.75) : 0, 4, dt)
    if (ref.current) {
      ref.current.quaternion.copy(state.camera.quaternion)
      ref.current.visible = mat.opacity > 0.01
    }
    if (ring.current) {
      const pulse = 1 + ((state.clock.elapsedTime * 0.7) % 1) * 0.4
      ring.current.scale.setScalar(damp(ring.current.scale.x, hot ? 1.45 : pulse, 6, dt))
    }
  })

  const enter = (e) => {
    if (!active()) return
    e.stopPropagation()
    useStore.getState().setHovered(organ)
    document.body.dataset.cursor = 'hover'
  }
  const leave = () => {
    useStore.getState().setHovered(null)
    delete document.body.dataset.cursor
  }
  const click = (e) => {
    if (!active()) return
    e.stopPropagation()
    leave()
    window.dispatchEvent(new CustomEvent('mediscan:navigate', { detail: `/${organ}` }))
  }

  return (
    <group ref={ref} position={position} renderOrder={20}>
      <mesh ref={ring} geometry={geo} material={mat} renderOrder={20} />
      <mesh geometry={dot} material={mat} renderOrder={20} />
      <mesh onPointerOver={enter} onPointerOut={leave} onClick={click}>
        <circleGeometry args={[0.08, 24]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  )
}
