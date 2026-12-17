import { useFrame, useLoader } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { useStore } from '../store'
import { BODY_OFFSET, damp, MODELS, PALETTE } from './atlas'

const tmp = new THREE.Color()
const tmp2 = new THREE.Color()
const HEALTHY_TISSUE = new THREE.Color('#9c2a22')
const SICK_TISSUE = new THREE.Color('#8f6a2e')

/* ------------------------------------------------------------------ */
/* Skin: soft glass-like body with a slow red scan band              */
/* ------------------------------------------------------------------ */
function makeSkinMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uSpeed: { value: 0.12 },
      uColor: { value: new THREE.Color('#7d4a3c') },
      uScan: { value: PALETTE.red.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vec4 mv = viewMatrix * w;
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        vW = w.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity, uTime, uSpeed;
      uniform vec3 uColor, uScan;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vW;
      void main() {
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
        float band = exp(-fract(vW.y * 0.5 - uTime * uSpeed) * 26.0);
        vec3 col = mix(uColor, uScan, clamp(band * 1.3, 0.0, 1.0));
        float a = (0.05 + fres * 0.55 + band * 0.22) * uOpacity;
        gl_FragColor = vec4(col, a);
      }`,
    transparent: true,
    depthWrite: false,
  })
}

export function Skin() {
  const gltf = useLoader(GLTFLoader, MODELS.skin)
  // Prepare once per loaded model. (React may run memos twice in development, so the
  // result is cached on the model itself: the animated material is always the one on screen.)
  const { scene, mat } = useMemo(() => {
    if (gltf.scene.userData.prep) return gltf.scene.userData.prep
    const mat = makeSkinMaterial()
    gltf.scene.traverse((o) => {
      if (o.isMesh) {
        o.material = mat
        o.renderOrder = 10 // drawn after the organs so they show through
      }
    })
    return (gltf.scene.userData.prep = { scene: gltf.scene, mat })
  }, [gltf])

  useFrame((state, dt) => {
    const { view, introDone, scanning } = useStore.getState()
    const target = !introDone ? 0 : view === 'home' ? 1 : view === 'about' ? 0.85 : view === 'knee' ? 0.1 : 0.28
    const u = mat.uniforms
    u.uOpacity.value = damp(u.uOpacity.value, target, 2.4, dt)
    u.uTime.value = state.clock.elapsedTime
    u.uSpeed.value = damp(u.uSpeed.value, scanning ? 0.9 : 0.12, 3, dt)
  })

  return <primitive object={scene} />
}

/* ------------------------------------------------------------------ */
/* Liver: real atlas geometry, wet-tissue material, risk-coloured glow */
/* ------------------------------------------------------------------ */
const riskColor = (risk, out) => {
  if (risk == null) return out.set('#000000')
  if (risk < 0.5) return out.copy(PALETTE.ok).lerp(PALETTE.warn, risk * 2)
  return out.copy(PALETTE.warn).lerp(PALETTE.bad, (risk - 0.5) * 2)
}

export function Liver() {
  const gltf = useLoader(GLTFLoader, MODELS.liver)
  const holder = useRef()
  const { scene, tissue, rim } = useMemo(() => {
    if (gltf.scene.userData.prep) return gltf.scene.userData.prep
    // risk outline: a fresnel shell pushed slightly out along the normals, in the risk colour
    const rim = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color('#16a34a') }, uOpacity: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position + normal * 0.0035, 1.0);
          vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uOpacity;
        varying vec3 vN; varying vec3 vV;
        void main() {
          float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.3);
          gl_FragColor = vec4(uColor, clamp(f * 1.8, 0.0, 1.0) * uOpacity);
        }`,
      transparent: true, depthWrite: false,
    })
    const tissue = new THREE.MeshPhysicalMaterial({
      color: '#9c2a22', roughness: 0.38, metalness: 0,
      clearcoat: 0.7, clearcoatRoughness: 0.28, sheen: 0.4, sheenColor: new THREE.Color('#ff9a8a'),
      emissive: new THREE.Color('#000000'), emissiveIntensity: 1,
    })
    const ligament = new THREE.MeshStandardMaterial({ color: '#efe6da', roughness: 0.6 })
    const capsules = []
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return
      const n = o.name.toLowerCase()
      // the atlas also contains surface patches and segments that overlap the capsule: show only the outer surface + ligaments
      let inLigament = false
      o.traverseAncestors((a) => { if (a.name.toLowerCase().includes('ligament_of_liver')) inLigament = true })
      if (n.includes('capsule')) { o.material = tissue; capsules.push(o) }
      else if (inLigament) o.material = ligament
      else o.visible = false
    })
    // add the outline shells after the traversal, so the loop above doesn't hide them
    capsules.forEach((o) => {
      const shell = new THREE.Mesh(o.geometry, rim)
      shell.renderOrder = 5
      o.add(shell)
    })
    return (gltf.scene.userData.prep = { scene: gltf.scene, tissue, rim })
  }, [gltf])

  useFrame((state, dt) => {
    const { liverRisk, scanning } = useStore.getState()
    const t = state.clock.elapsedTime
    riskColor(liverRisk, tmp)
    const pulse = scanning === 'liver' ? 0.25 + Math.sin(t * 8) * 0.2 : liverRisk == null ? 0 : 0.22 + Math.sin(t * 2.2) * 0.06
    tissue.emissive.lerp(scanning === 'liver' ? PALETTE.red : tmp, 1 - Math.exp(-4 * dt))
    tissue.emissiveIntensity = damp(tissue.emissiveIntensity, pulse * 0.6, 5, dt)
    // the organ itself changes too: healthy = rich red, diseased = dull yellow-brown (jaundiced / cirrhotic look)
    const sick = liverRisk == null ? 0 : THREE.MathUtils.smoothstep(liverRisk, 0.3, 0.95)
    tissue.color.lerp(tmp2.copy(HEALTHY_TISSUE).lerp(SICK_TISSUE, sick), 1 - Math.exp(-2.5 * dt))
    tissue.roughness = damp(tissue.roughness, 0.38 + sick * 0.3, 2.5, dt)
    const showRim = scanning === 'liver' || liverRisk != null
    rim.uniforms.uColor.value.lerp(scanning === 'liver' ? PALETTE.red : tmp, 1 - Math.exp(-4 * dt))
    rim.uniforms.uOpacity.value = damp(rim.uniforms.uOpacity.value, showRim ? 0.85 + Math.sin(t * 2.4) * 0.15 : 0, 4, dt)
    if (holder.current) {
      const s = scanning === 'liver' ? 1 + Math.sin(t * 9) * 0.012 : 1
      holder.current.scale.setScalar(damp(holder.current.scale.x, s, 8, dt))
    }
  })

  return (
    <group ref={holder}>
      <primitive object={scene} />
    </group>
  )
}

/* ------------------------------------------------------------------ */
/* Knees: real bones. The analysed right knee narrows its joint space  */
/* and grows osteophytes as the predicted grade rises.                 */
/* ------------------------------------------------------------------ */
const bone = () => new THREE.MeshPhysicalMaterial({ color: '#eadfcd', roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.6 })
const cartilage = () => new THREE.MeshPhysicalMaterial({ color: '#d9e6f1', roughness: 0.25, clearcoat: 0.8, emissive: new THREE.Color('#000000') })
const meniscus = () => new THREE.MeshPhysicalMaterial({ color: '#9fd8d6', roughness: 0.35, clearcoat: 0.6, emissive: new THREE.Color('#000000') })

function dressKnee(root, mats) {
  const parts = {}
  root.traverse((o) => {
    if (!o.isMesh) return
    const n = o.name.toLowerCase()
    if (/^vh_[mf]_(tibia|fibula|patella|femur)_[lr]$/.test(n)) { o.material = mats.bone; parts[n.split('_')[2]] = o }
    else if (n.includes('articular_cartilage')) { o.material = mats.cartilage; parts.cartilage = o }
    else if (n.includes('meniscus')) { o.material = mats.meniscus; parts.meniscus = o }
    else o.visible = false // landmark patches (entheses, condyle surfaces) used by the atlas
  })
  return parts
}

const GAP = [0, 0.004, 0.009] // how far the femur sinks (metres) for Healthy / Moderate / Severe
const MENISCUS = [1, 0.7, 0.35]
const SPUR = [0, 0.7, 1.3]
const GRADE = [PALETTE.ok, PALETTE.warn, PALETTE.bad]

export function Knees() {
  const right = useLoader(GLTFLoader, MODELS.kneeR)
  const left = useLoader(GLTFLoader, MODELS.kneeL)
  const spurs = useRef([])

  const { mats, parts, spurMat, menCenter } = useMemo(() => {
    if (right.scene.userData.prep) return right.scene.userData.prep
    const mats = { bone: bone(), cartilage: cartilage(), meniscus: meniscus() }
    const parts = dressKnee(right.scene, mats)
    dressKnee(left.scene, { bone: mats.bone, cartilage: cartilage(), meniscus: meniscus() })
    const spurMat = new THREE.MeshPhysicalMaterial({ color: '#f1d9c4', roughness: 0.5, emissive: new THREE.Color('#dc2626'), emissiveIntensity: 0.35 })
    let menCenter = -0.4236
    if (parts.meniscus) {
      parts.meniscus.geometry.computeBoundingBox()
      const b = parts.meniscus.geometry.boundingBox
      menCenter = (b.min.y + b.max.y) / 2
    }
    return (right.scene.userData.prep = { mats, parts, spurMat, menCenter })
  }, [right, left])

  // osteophytes at the tibial plateau and femoral condyle margins (atlas coordinates)
  const spurSpots = useMemo(() => [
    [-0.214, -0.421, -0.035, Math.PI / 2], [-0.106, -0.421, -0.035, -Math.PI / 2],
    [-0.21, -0.423, 0.0, Math.PI / 2], [-0.108, -0.423, 0.0, -Math.PI / 2],
    [-0.177, -0.405, -0.03, Math.PI / 2.3], [-0.097, -0.405, -0.03, -Math.PI / 2.3],
  ], [])
  const spurGeo = useMemo(() => new THREE.ConeGeometry(0.0035, 0.012, 14), [])

  useFrame((state, dt) => {
    const { kneeGrade, scanning } = useStore.getState()
    const t = state.clock.elapsedTime
    const g = kneeGrade ?? 0
    const k = 1 - Math.exp(-3 * dt)

    if (parts.femur) parts.femur.position.y = damp(parts.femur.position.y, -(kneeGrade == null ? 0 : GAP[g]), 3, dt)
    if (parts.patella) parts.patella.position.y = damp(parts.patella.position.y, -(kneeGrade == null ? 0 : GAP[g] * 0.7), 3, dt)
    if (parts.meniscus) {
      const s = damp(parts.meniscus.scale.y, kneeGrade == null ? 1 : MENISCUS[g], 3, dt)
      parts.meniscus.scale.y = s
      parts.meniscus.position.y = menCenter * (1 - s) - (1 - s) * 0.004
    }
    const glow = kneeGrade == null ? tmp.set('#000000') : tmp.copy(GRADE[g])
    mats.cartilage.emissive.lerp(scanning === 'knee' ? PALETTE.teal : glow, k)
    mats.meniscus.emissive.lerp(scanning === 'knee' ? PALETTE.teal : glow, k)
    const pulse = scanning === 'knee' ? 0.35 + Math.sin(t * 8) * 0.25 : kneeGrade == null ? 0 : 0.25 + Math.sin(t * 2.5) * 0.08
    mats.cartilage.emissiveIntensity = mats.meniscus.emissiveIntensity = pulse
    const sp = kneeGrade == null ? 0.0001 : SPUR[g] + 0.0001
    spurs.current.forEach((m) => m && m.scale.setScalar(damp(m.scale.x, sp, 3, dt)))
    spurMat.emissiveIntensity = 0.25 + Math.sin(t * 3) * 0.15
  })

  return (
    <>
      <primitive object={right.scene} />
      <primitive object={left.scene} />
      {spurSpots.map(([x, y, z, rz], i) => (
        <mesh key={i} ref={(m) => (spurs.current[i] = m)} geometry={spurGeo} material={spurMat}
          position={[x, y, z]} rotation={[0, 0, rz]} scale={0.0001} />
      ))}
    </>
  )
}

/** The whole figure, lifted so the feet stand on y = 0. */
export default function Anatomy() {
  const group = useRef()
  // all models are loaded once this mounts (it sits inside <Suspense>): tell the intro loader
  useEffect(() => { window.dispatchEvent(new Event('mediscan:scene-ready')) }, [])
  useFrame((state, dt) => {
    const { view } = useStore.getState()
    if (group.current) group.current.rotation.y = damp(group.current.rotation.y, view === 'home' ? Math.sin(state.clock.elapsedTime * 0.2) * 0.06 : 0, 2, dt)
  })
  return (
    <group ref={group} position={[0, BODY_OFFSET, 0]}>
      <Liver />
      <Knees />
      <Skin />
    </group>
  )
}
