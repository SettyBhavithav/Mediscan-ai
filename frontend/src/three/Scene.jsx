import { Canvas, useThree } from '@react-three/fiber'
import { Component, Suspense, useEffect } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import Anatomy from './Anatomy'
import CameraRig from './CameraRig'
import { Floor, Hotspots } from './Environment'
import LabelProjector from './LabelProjector'

const BG = '#f8ece4'

// report model download progress to the intro loader (which lives in the main bundle)
THREE.DefaultLoadingManager.onProgress = (_url, loaded, total) =>
  window.dispatchEvent(new CustomEvent('mediscan:assets', { detail: total ? loaded / total : 0 }))
THREE.DefaultLoadingManager.onLoad = () => window.dispatchEvent(new CustomEvent('mediscan:assets', { detail: 1 }))

/** Soft studio reflections so the wet tissue and bone surfaces read as real. */
function Studio() {
  const { gl, scene } = useThree()
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    scene.environmentIntensity = 0.55
    return () => {
      env.dispose()
      pmrem.dispose()
      scene.environment = null
    }
  }, [gl, scene])
  return null
}

class SceneBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(err) {
    console.error('[MediScan] 3D scene failed to load:', err)
    window.dispatchEvent(new CustomEvent('mediscan:scene-error'))
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export default function Scene() {
  const small = typeof window !== 'undefined' && window.innerWidth < 900
  return (
    <div className="scene" aria-hidden="true">
      <SceneBoundary>
        <Canvas
          dpr={small ? [1, 1.5] : [1, 2]}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
          camera={{ fov: 32, near: 0.01, far: 60, position: [0, 2.6, 9] }}
          onCreated={(s) => { if (import.meta.env.DEV) window.__r3f = s }}
        >
          <color attach="background" args={[BG]} />
          <fog attach="fog" args={[BG, 7, 18]} />
          <hemisphereLight args={['#fffaf6', '#ead6c8', 1.15]} />
          <directionalLight position={[2.5, 4, 3]} intensity={2.3} color="#ffffff" />
          <directionalLight position={[-3, 2, -2.5]} intensity={0.8} color="#ffe3e6" />
          <directionalLight position={[0, 2.5, -4]} intensity={0.9} color="#dbeafe" />
          <Studio />
          <CameraRig />
          <LabelProjector />
          <Suspense fallback={null}>
            <Anatomy />
            <Hotspots />
          </Suspense>
          <Floor />
        </Canvas>
      </SceneBoundary>
    </div>
  )
}
