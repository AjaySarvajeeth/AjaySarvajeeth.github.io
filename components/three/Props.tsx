'use client'

import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { profile } from '@/data/profile'
import { sceneState } from './sceneState'
import { ACCENT, getGlowTexture } from './textures'
import { BENCH_POS, CAPSULE_POS, CERTS_STAND, STATIONS, world } from './world'
import type { PoseMode } from './world'

const ease = (t: number) => 1 - Math.pow(1 - THREE.MathUtils.clamp(t, 0, 1), 3)

/** 0 far away → 1 when the avatar is within `near` of a spot (props only exist while it uses them) */
function presence(mode: PoseMode, x: number, z: number, near: number, far: number) {
  if (!world.poses.has(mode)) return 0
  const d = Math.hypot(world.walker.pos.x - x, world.walker.pos.z - z)
  return (1 - THREE.MathUtils.smoothstep(d, near, far)) * world.params.avatar
}

function useFade(group: React.RefObject<THREE.Group>, mats: THREE.Material[], vis: () => number, animate: boolean) {
  const v = useRef(0)
  useFrame((_, delta) => {
    const target = vis()
    v.current = animate ? THREE.MathUtils.damp(v.current, target, 4, Math.min(delta, 0.05)) : target
    if (group.current) group.current.visible = v.current > 0.01
    for (const m of mats) m.opacity = v.current * (m.userData.base ?? 1)
  })
  return v
}

const basic = (color: THREE.ColorRepresentation, base = 1, additive = false) => {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: !additive, toneMapped: false })
  if (additive) m.blending = THREE.AdditiveBlending
  m.userData.base = base
  return m
}

/** About: a floating holo-bench the avatar sits on (seat top ≈ 0.46). */
export function HoloBench({ animate }: { animate: boolean }) {
  const group = useRef<THREE.Group>(null)
  const mats = useMemo(() => {
    const seat = new THREE.MeshStandardMaterial({ color: '#0b1324', metalness: 0.6, roughness: 0.35, transparent: true })
    seat.userData.base = 0.95
    const edge = basic(new THREE.Color(ACCENT.cyan).multiplyScalar(2.2))
    const under = basic(ACCENT.cyan, 0.35, true)
    under.map = getGlowTexture()
    return { seat, edge, under }
  }, [])
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats])
  useFade(group, Object.values(mats), () => presence('sit', BENCH_POS.x, BENCH_POS.z, 1.2, 3.2), animate)
  // Faces the About camera
  const yaw = useMemo(() => {
    const cam = STATIONS.find((st) => st.slot === 'about')?.camera ?? [0, 0, 0]
    return Math.atan2(cam[0] - BENCH_POS.x, cam[2] - BENCH_POS.z)
  }, [])
  return (
    <group ref={group} position={BENCH_POS} rotation={[0, yaw, 0]} visible={false}>
      <group position={[0, 0, -0.12]}>
        <mesh position={[0, 0.42, 0]} material={mats.seat}>
          <boxGeometry args={[1.25, 0.08, 0.46]} />
        </mesh>
        {/* neon edges */}
        <mesh position={[0, 0.462, 0.232]} material={mats.edge}>
          <boxGeometry args={[1.25, 0.012, 0.012]} />
        </mesh>
        <mesh position={[0, 0.462, -0.232]} material={mats.edge}>
          <boxGeometry args={[1.25, 0.012, 0.012]} />
        </mesh>
        {[-0.5, 0.5].map((x) => (
          <group key={x} position={[x, 0, 0]}>
            <mesh position={[0, 0.19, 0]} material={mats.seat}>
              <boxGeometry args={[0.06, 0.38, 0.36]} />
            </mesh>
            <mesh position={[0, 0.19, 0.182]} material={mats.edge}>
              <boxGeometry args={[0.012, 0.38, 0.008]} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.under}>
          <planeGeometry args={[1.9, 1.1]} />
        </mesh>
      </group>
    </group>
  )
}

const BURST = 6

const glassShader = {
  vertexShader: /* glsl */ `
varying vec3 vN;
varying vec3 vView;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vView = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
  fragmentShader: /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uOpacity;
varying vec3 vN;
varying vec3 vView;
varying vec2 vUv;
void main() {
  float fres = pow(1.0 - abs(dot(normalize(vN), vView)), 2.5);
  float sweep = smoothstep(0.06, 0.0, abs(fract(uTime * 0.25) - vUv.y)) * 0.6;
  gl_FragColor = vec4(uColor * (0.9 + sweep * 1.5), (0.02 + 0.4 * fres + sweep * 0.15) * uOpacity);
}`
}

/** Badge face for the capsule: amber ring with the certification count. */
function capsuleBadgeTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(128, 128, 20, 128, 128, 124)
  grad.addColorStop(0, '#3b2a08')
  grad.addColorStop(1, '#120c02')
  g.fillStyle = grad
  g.beginPath()
  g.arc(128, 128, 122, 0, Math.PI * 2)
  g.fill()
  g.lineWidth = 8
  g.strokeStyle = '#fbbf24'
  g.stroke()
  g.lineWidth = 2
  g.beginPath()
  g.arc(128, 128, 104, 0, Math.PI * 2)
  g.stroke()
  g.fillStyle = '#fde68a'
  g.textAlign = 'center'
  g.font = '700 92px ui-sans-serif, system-ui, sans-serif'
  g.fillText(String(profile.certifications.length), 128, 150)
  g.font = '600 24px ui-monospace, monospace'
  g.fillText('CERTIFIED', 128, 190)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Certifications: a glass capsule on a pedestal; the avatar opens it and badges burst out. */
export function CertCapsule({ animate }: { animate: boolean }) {
  const group = useRef<THREE.Group>(null)
  const glass = useRef<THREE.Mesh>(null)
  const lid = useRef<THREE.Mesh>(null)
  const badge = useRef<THREE.Group>(null)
  const burst = useRef<Array<THREE.Sprite | null>>([])
  const tex = useMemo(() => (typeof document === 'undefined' ? null : capsuleBadgeTexture()), [])
  const glow = useMemo(() => getGlowTexture(), [])
  const mats = useMemo(() => {
    const amber = new THREE.Color('#fbbf24')
    const pedestal = new THREE.MeshStandardMaterial({ color: '#141018', metalness: 0.7, roughness: 0.3, transparent: true })
    const ring = basic(amber.clone().multiplyScalar(2.2))
    const glassM = new THREE.ShaderMaterial({
      ...glassShader,
      uniforms: { uColor: { value: amber }, uTime: { value: 0 }, uOpacity: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    })
    const face = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })
    const halo = new THREE.SpriteMaterial({ map: glow, color: amber, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    halo.userData.base = 0.22
    const sparks = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 })
    return { pedestal, ring, glassM, face, halo, sparks }
  }, [tex, glow])
  useEffect(() => () => (Object.values(mats).forEach((m) => m.dispose()), tex?.dispose()), [mats, tex])
  const vis = useFade(
    group,
    [mats.pedestal, mats.ring, mats.face, mats.halo],
    () => presence('open', CERTS_STAND.x, CERTS_STAND.z, 0.9, 2.2),
    animate
  )
  const open = useRef(0)
  useFrame((frame, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = frame.clock.elapsedTime
    open.current = animate ? THREE.MathUtils.damp(open.current, sceneState.capsuleOpen ? 1 : 0, 5, dt) : sceneState.capsuleOpen ? 1 : 0
    const o = open.current
    mats.glassM.uniforms.uTime.value = t
    mats.glassM.uniforms.uOpacity.value = vis.current
    // The glass sinks into the pedestal and the lid lifts off
    if (glass.current) {
      glass.current.scale.y = 1 - o * 0.85
      glass.current.position.y = 0.9 - o * 0.3
    }
    if (lid.current) lid.current.position.y = 1.25 + o * 0.45
    const since = (performance.now() - sceneState.capsuleAt) / 1000
    if (badge.current) {
      const flip = since < 1.4 ? Math.PI * 2 * ease(since / 1.4) : 0
      badge.current.rotation.y = Math.sin(t * 0.7) * 0.5 + flip
      badge.current.position.y = 0.88 + o * 0.5 + Math.sin(t * 1.3) * 0.03
    }
    // Badges burst up and out of the capsule when it opens
    burst.current.forEach((s, i) => {
      if (!s) return
      const k = since / 1.8
      s.visible = k >= 0 && k < 1 && vis.current > 0.05
      if (!s.visible) return
      const a = (i / BURST) * Math.PI * 2 + 0.4
      const r = ease(k) * 0.55
      s.position.set(Math.cos(a) * r, 1.1 + ease(k) * (0.9 + (i % 3) * 0.2), Math.sin(a) * r)
      s.scale.setScalar(0.14 * (1 - k * 0.4))
    })
    const since01 = THREE.MathUtils.clamp(since / 1.8, 0, 1)
    mats.sparks.opacity = since < 1.8 ? (1 - since01) * vis.current : 0
  })
  return (
    <group ref={group} position={CAPSULE_POS} visible={false}>
      <mesh position={[0, 0.27, 0]} material={mats.pedestal}>
        <cylinderGeometry args={[0.22, 0.28, 0.54, 32]} />
      </mesh>
      <mesh position={[0, 0.545, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.ring}>
        <ringGeometry args={[0.2, 0.235, 48]} />
      </mesh>
      <mesh ref={glass} position={[0, 0.9, 0]} material={mats.glassM}>
        <cylinderGeometry args={[0.2, 0.2, 0.7, 32, 1, true]} />
      </mesh>
      <mesh ref={lid} position={[0, 1.25, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.ring}>
        <ringGeometry args={[0.16, 0.21, 48]} />
      </mesh>
      <group ref={badge} position={[0, 0.88, 0]}>
        {[0, Math.PI].map((r) => (
          <mesh key={r} rotation={[0, r, 0]} material={mats.face}>
            <circleGeometry args={[0.13, 40]} />
          </mesh>
        ))}
      </group>
      <sprite position={[0, 0.95, 0]} scale={0.75} material={mats.halo} />
      {Array.from({ length: BURST }, (_, i) => (
        <sprite
          key={i}
          ref={(el) => {
            burst.current[i] = el
          }}
          material={mats.sparks}
          visible={false}
        />
      ))}
    </group>
  )
}
