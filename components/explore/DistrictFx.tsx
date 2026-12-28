'use client'

import { useFrame, useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { sound } from '@/components/sound/engine'
import { DISTRICTS, PADS, ROUTES, roleYear } from './districts'
import { director, tick } from './director'
import { input } from './input'
import layout from './layout.json'
import { portalWarp, timeWarp } from './sequences'
import { exploreStore, interactables, live } from './store'
import { fallsOrigin } from './water'

/** Runs the director's tweens before anything else each frame. */
export function DirectorTick() {
  useFrame((_, delta) => tick(Math.min(delta, 0.05)), -1)
  return null
}

const DEFAULT_FOG = new THREE.Color('#0b0918')

/** Fog and a faint ambient tint drift towards the current district's palette. */
export function Atmosphere() {
  const scene = useThree((s) => s.scene)
  const tint = useRef<THREE.AmbientLight>(null)
  const target = useMemo(() => ({ fog: new THREE.Color(), tint: new THREE.Color() }), [])
  useFrame((_, delta) => {
    const d = DISTRICTS[exploreStore.get().zone ?? '']
    target.fog.copy(d ? new THREE.Color(d.fog) : DEFAULT_FOG)
    target.tint.set(d ? d.color : '#000000')
    const k = 1 - Math.exp(-1.5 * Math.min(delta, 0.05))
    const fog = scene.fog as THREE.Fog | null
    fog?.color.lerp(target.fog, k)
    tint.current?.color.lerp(target.tint, k)
  })
  return <ambientLight ref={tint} intensity={0.16} color="#000000" />
}

// ---------------------------------------------------------------- light wave on entering a district
const waveShader = {
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
uniform vec3 uColor;
uniform float uFade;
varying vec2 vUv;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float ring = smoothstep(0.86, 0.97, r) * smoothstep(1.0, 0.97, r);
  float fill = smoothstep(0.97, 0.2, r) * 0.08;
  gl_FragColor = vec4(uColor * 2.2, (ring + fill) * uFade);
}`
}

export function DistrictWave() {
  const mesh = useRef<THREE.Mesh>(null)
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        ...waveShader,
        uniforms: { uColor: { value: new THREE.Color() }, uFade: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      }),
    []
  )
  useEffect(() => () => material.dispose(), [material])
  const s = useRef({ zone: null as string | null, t: 99, at: new THREE.Vector3(), lastEnter: new Map<string, number>() })
  useFrame((frame, delta) => {
    const st = s.current
    const zone = exploreStore.get().zone
    if (zone !== st.zone) {
      st.zone = zone
      const now = frame.clock.elapsedTime
      // Only on a real arrival, not when hovering on a boundary
      if (zone && DISTRICTS[zone] && now - (st.lastEnter.get(zone) ?? -99) > 6 && exploreStore.get().ready && !exploreStore.get().cinematic) {
        st.t = 0
        st.at.set(live.pos.x, live.pos.y + 0.06, live.pos.z)
        material.uniforms.uColor.value.set(DISTRICTS[zone].color)
        sound.play('district')
      }
      if (zone) st.lastEnter.set(zone, now)
    }
    const m = mesh.current
    if (!m) return
    st.t += Math.min(delta, 0.05)
    const k = st.t / 1.6
    m.visible = k < 1 && !director.reduced
    if (!m.visible) return
    m.position.copy(st.at)
    m.scale.setScalar(1 + k * 30)
    material.uniforms.uFade.value = (1 - k) * (1 - k)
  })
  return (
    <mesh ref={mesh} material={material} rotation={[-Math.PI / 2, 0, 0]} visible={false} renderOrder={6}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  )
}

// ---------------------------------------------------------------- guide trails
function ribbon(points: Array<[number, number]>, width: number) {
  const pos: number[] = []
  const dist: number[] = []
  const idx: number[] = []
  let total = 0
  const samples: Array<[number, number, number]> = []
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i]
    const [bx, bz] = points[i + 1]
    const L = Math.hypot(bx - ax, bz - az)
    const n = Math.max(1, Math.ceil(L / 0.3))
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      const t = k / n
      samples.push([ax + (bx - ax) * t, az + (bz - az) * t, total + L * t])
    }
    total += L
  }
  samples.forEach(([x, z, d], i) => {
    const [px, pz] = samples[Math.max(0, i - 1)]
    const [nx, nz] = samples[Math.min(samples.length - 1, i + 1)]
    const dx = nx - px
    const dz = nz - pz
    const L = Math.hypot(dx, dz) || 1
    const ox = (-dz / L) * width
    const oz = (dx / L) * width
    pos.push(x + ox, 0.035, z + oz, x - ox, 0.035, z - oz)
    dist.push(d, d)
    if (i > 0) {
      const a = (i - 1) * 2
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2)
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aDist', new THREE.Float32BufferAttribute(dist, 1))
  g.setIndex(idx)
  return { geometry: g, total }
}

const guideShader = {
  vertexShader: /* glsl */ `
attribute float aDist;
varying float vDist;
void main() { vDist = aDist; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uTotal;
varying float vDist;
void main() {
  float x = fract(vDist / 5.0 - uTime * 0.55);
  float head = pow(1.0 - x, 7.0);
  float fade = smoothstep(0.0, 1.2, vDist) * smoothstep(uTotal, uTotal - 1.5, vDist);
  gl_FragColor = vec4(uColor * (0.5 + 3.0 * head), (0.18 + 0.82 * head) * fade);
}`
}

/** Pulses of light running along the ground from the plaza out to each district. */
export function Guides() {
  const routes = useMemo(
    () =>
      ROUTES.map((r) => {
        const { geometry, total } = ribbon(r.points, 0.07)
        const material = new THREE.ShaderMaterial({
          ...guideShader,
          uniforms: { uColor: { value: new THREE.Color(DISTRICTS[r.district].color) }, uTime: { value: 0 }, uTotal: { value: total } },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
        return { geometry, material, id: r.district }
      }),
    []
  )
  useEffect(() => () => routes.forEach((r) => (r.geometry.dispose(), r.material.dispose())), [routes])
  useFrame((frame) => routes.forEach((r) => (r.material.uniforms.uTime.value = frame.clock.elapsedTime)))
  return (
    <>
      {routes.map((r) => (
        <mesh key={r.id} geometry={r.geometry} material={r.material} renderOrder={4} />
      ))}
    </>
  )
}

// ---------------------------------------------------------------- teleport pads
const beamShader = {
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
varying vec2 vUv;
void main() {
  float bands = 0.6 + 0.4 * sin(vUv.y * 40.0 - uTime * 5.0);
  float a = pow(1.0 - vUv.y, 3.0) * 0.16 * bands;
  gl_FragColor = vec4(uColor * 1.6, a);
}`
}

export function Pads({ onOpen }: { onOpen: (id: string) => void }) {
  const rings = useRef<Array<THREE.Mesh | null>>([])
  const beams = useMemo(
    () =>
      PADS.map(
        (p) =>
          new THREE.ShaderMaterial({
            ...beamShader,
            uniforms: { uColor: { value: new THREE.Color(DISTRICTS[p.district].color) }, uTime: { value: 0 } },
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending
          })
      ),
    []
  )
  useEffect(() => () => beams.forEach((m) => m.dispose()), [beams])
  useFrame((frame) => {
    const t = frame.clock.elapsedTime
    beams.forEach((m) => (m.uniforms.uTime.value = t))
    rings.current.forEach((r, i) => r && (r.rotation.z = t * (i % 2 ? 0.8 : -0.8)))
  })
  const click = (id: string) => (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return
    e.stopPropagation()
    const pad = PADS.find((p) => p.id === id)!
    if (Math.hypot(live.pos.x - pad.pos[0], live.pos.z - pad.pos[2]) < 1.2 && Math.abs(live.pos.y - pad.pos[1]) < 1.4) onOpen(id)
    else input.target = { pos: pad.pos, run: true, then: id }
  }
  return (
    <>
      {PADS.map((p, i) => {
        const col = new THREE.Color(DISTRICTS[p.district].color)
        return (
          <group key={p.id} position={p.pos} onClick={click(p.id)}>
            <mesh rotation={[-Math.PI / 2, 0, Math.PI / 6]} position={[0, 0.04, 0]}>
              <circleGeometry args={[0.95, 6]} />
              <meshBasicMaterial color="#05080d" />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, Math.PI / 6]} position={[0, 0.05, 0]}>
              <ringGeometry args={[0.86, 0.95, 6]} />
              <meshBasicMaterial color={col.clone().multiplyScalar(2)} />
            </mesh>
            <mesh
              ref={(el) => {
                rings.current[i] = el
              }}
              rotation={[-Math.PI / 2, 0, 0]}
              position={[0, 0.06, 0]}
            >
              <ringGeometry args={[0.42, 0.5, 32, 1, 0, Math.PI * 1.4]} />
              <meshBasicMaterial color={col.clone().multiplyScalar(1.6)} transparent opacity={0.9} />
            </mesh>
            <mesh position={[0, 1.1, 0]} material={beams[i]}>
              <cylinderGeometry args={[0.62, 0.8, 2.2, 24, 1, true]} />
            </mesh>
          </group>
        )
      })}
    </>
  )
}

// ---------------------------------------------------------------- ambience + triggers
/** Sound beds by location, the portal's step-in trigger and the Time Tunnel gates. */
export function Triggers() {
  const s = useRef({ portalArmed: true, z: live.pos.z })
  const gates = useMemo(
    () =>
      layout.gates
        .map((g) => {
          const it = interactables.find((x) => x.kind === 'job' && x.pos[2] === g.pos[2])
          return it ? { z: g.pos[2], job: it.index, id: it.id, year: roleYear(it.index) ?? 0 } : null
        })
        .filter((g): g is { z: number; job: number; id: string; year: number } => !!g),
    []
  )
  const falls = useMemo(() => fallsOrigin(), [])

  useFrame(() => {
    const p = live.pos
    const st = s.current
    // Sound beds
    const pond = layout.pond.pos
    const water = Math.max(
      1 - Math.hypot(p.x - pond[0], p.z - pond[2]) / 12,
      1 - Math.hypot(p.x - falls.origin.x, p.z - falls.origin.y) / 10
    )
    const r = Math.hypot(p.x, p.z)
    const leaves = 0.25 + 0.75 * THREE.MathUtils.smoothstep(r, 10, 22)
    const portal = layout.portal.pos
    const hum = 1 - Math.hypot(p.x - portal[0], p.z - portal[2]) / 9
    sound.setAmbience({ water: Math.max(0, water), leaves, hum: Math.max(0, hum) })

    if (director.locked || !exploreStore.get().ready) {
      st.z = p.z
      return
    }
    // Portal: walking into the swirl steps through it
    const { pos, yaw } = layout.portal
    const dx = p.x - pos[0]
    const dz = p.z - pos[2]
    const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw)
    const lz = dx * Math.sin(yaw) + dz * Math.cos(yaw)
    const inside = Math.abs(lx) < 1.6 && lz > -0.6 && lz < 0.7 && p.y < 1.2
    if (inside && st.portalArmed) {
      st.portalArmed = false
      void portalWarp()
    } else if (!inside && Math.hypot(dx, dz) > 3.4) st.portalArmed = true

    // Time Tunnel: crossing a gate is a jump in time
    const wk = layout.walkway
    if (p.x > wk.x[0] - 1 && p.x < wk.x[1] + 1) {
      for (const g of gates) {
        if ((st.z - g.z) * (p.z - g.z) < 0) {
          const north = p.z < st.z
          // The gate you came from (or a year before) is where the counter starts
          const behind = gates.filter((o) => (north ? o.z > g.z : o.z < g.z)).sort((a, b) => Math.abs(a.z - g.z) - Math.abs(b.z - g.z))[0]
          timeWarp(behind?.year ?? g.year - 1, g.year)
          exploreStore.markRead(g.job)
          exploreStore.set({ card: g.id })
        }
      }
    }
    st.z = p.z
  })
  return null
}
