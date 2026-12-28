'use client'

import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { projects } from '@/data/projects'
import layout from './layout.json'
import { exploreStore, live } from './store'

const holoVertex = /* glsl */ `
varying vec3 vN;
varying vec3 vView;
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vView = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`

const holoFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uFocus;
varying vec3 vN;
varying vec3 vView;
varying vec3 vWorld;
void main() {
  float fres = pow(1.0 - abs(dot(normalize(vN), vView)), 2.0);
  float scan = 0.65 + 0.35 * sin(vWorld.y * 90.0 - uTime * 6.0);
  float flicker = 0.92 + 0.08 * sin(uTime * 37.0);
  float a = (0.12 + 0.75 * fres) * scan * flicker * (0.55 + 0.45 * uFocus);
  gl_FragColor = vec4(uColor * (1.2 + 1.4 * fres), a);
}`

function holoMaterial(color: THREE.ColorRepresentation) {
  return new THREE.ShaderMaterial({
    vertexShader: holoVertex,
    fragmentShader: holoFragment,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uFocus: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending
  })
}

function lineMaterial(color: THREE.ColorRepresentation) {
  return new THREE.LineBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.8), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })
}

type Model = { group: THREE.Group; update: (t: number) => void; materials: THREE.Material[] }

function edges(geo: THREE.BufferGeometry, mat: THREE.LineBasicMaterial) {
  return new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), mat)
}

/** Azure disk agent: a cloud over a rack of disks that resize one after another. */
function cloudDisks(color: string): Model {
  const g = new THREE.Group()
  const mat = holoMaterial(color)
  const line = lineMaterial(color)
  for (const [x, y, r] of [
    [-0.12, 0.33, 0.12],
    [0.02, 0.37, 0.15],
    [0.16, 0.32, 0.11]
  ]) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat)
    m.position.set(x, y, 0)
    g.add(m)
  }
  const disks: THREE.Mesh[] = []
  for (let i = 0; i < 3; i++) {
    const geo = new THREE.CylinderGeometry(0.07, 0.07, 1, 20)
    const d = new THREE.Mesh(geo, mat)
    d.position.set(-0.16 + i * 0.16, 0, 0)
    d.add(edges(geo, line))
    disks.push(d)
    g.add(d)
  }
  return {
    group: g,
    materials: [mat, line],
    update(t) {
      disks.forEach((d, i) => {
        const phase = (t * 0.5 + i / 3) % 1
        const h = 0.06 + 0.16 * THREE.MathUtils.smoothstep(phase, 0.2, 0.5)
        d.scale.y = h
        d.position.y = -0.05 + h / 2
      })
    }
  }
}

/** Fraud detection: a card swept by a scanner, flagging red or passing green. */
function cardScanner(color: string): Model {
  const g = new THREE.Group()
  const mat = holoMaterial(color)
  const line = lineMaterial(color)
  const cardGeo = new THREE.BoxGeometry(0.42, 0.26, 0.015)
  const card = new THREE.Mesh(cardGeo, mat)
  card.add(edges(cardGeo, line))
  const chip = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.055), mat)
  chip.position.set(-0.12, 0.03, 0.01)
  card.add(chip)
  card.position.y = 0.15
  g.add(card)
  const scanMat = holoMaterial('#ffffff')
  const scanner = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.36), scanMat)
  scanner.position.set(0, 0.15, 0.03)
  g.add(scanner)
  const verdict = holoMaterial('#34d399')
  const shield = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 8, 32), verdict)
  shield.position.set(0.24, 0.34, 0)
  g.add(shield)
  return {
    group: g,
    materials: [mat, line, scanMat, verdict],
    update(t) {
      const k = (t * 0.6) % 1
      scanner.position.x = -0.22 + k * 0.44
      card.rotation.y = Math.sin(t * 0.7) * 0.4
      const flagged = Math.floor(t * 0.6) % 3 === 2
      ;(verdict.uniforms.uColor.value as THREE.Color).set(flagged ? '#f43f5e' : '#34d399')
    }
  }
}

/** Offline RAG: documents orbiting a wireframe brain, linked by retrieval threads. */
function docsBrain(color: string): Model {
  const g = new THREE.Group()
  const mat = holoMaterial(color)
  const line = lineMaterial(color)
  const brainGeo = new THREE.IcosahedronGeometry(0.15, 1)
  const brain = new THREE.Mesh(brainGeo, mat)
  brain.add(edges(brainGeo, line))
  brain.position.y = 0.2
  g.add(brain)
  const docs: THREE.Mesh[] = []
  const threadGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 10 }, () => new THREE.Vector3()))
  const threads = new THREE.LineSegments(threadGeo, line)
  g.add(threads)
  for (let i = 0; i < 5; i++) {
    const geo = new THREE.PlaneGeometry(0.08, 0.1)
    const d = new THREE.Mesh(geo, mat)
    d.add(edges(geo, line))
    docs.push(d)
    g.add(d)
  }
  return {
    group: g,
    materials: [mat, line],
    update(t) {
      brain.rotation.y = t * 0.4
      const pos = threadGeo.attributes.position as THREE.BufferAttribute
      docs.forEach((d, i) => {
        const a = t * 0.8 + (i / docs.length) * Math.PI * 2
        d.position.set(Math.cos(a) * 0.3, 0.2 + Math.sin(a * 2 + i) * 0.06, Math.sin(a) * 0.3)
        d.lookAt(0, 0.2, 0)
        pos.setXYZ(i * 2, d.position.x, d.position.y, d.position.z)
        pos.setXYZ(i * 2 + 1, 0, 0.2, 0)
      })
      pos.needsUpdate = true
    }
  }
}

/** Bike demand: a bike rolling in front of a rising demand curve. */
function bikeChart(color: string): Model {
  const g = new THREE.Group()
  const mat = holoMaterial(color)
  const line = lineMaterial(color)
  const wheels: THREE.Mesh[] = []
  for (const x of [-0.13, 0.13]) {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.008, 8, 32), mat)
    w.position.set(x, 0.08, 0)
    const spokePts: THREE.Vector3[] = []
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI) / 3
      spokePts.push(new THREE.Vector3(Math.cos(a) * 0.075, Math.sin(a) * 0.075, 0), new THREE.Vector3(-Math.cos(a) * 0.075, -Math.sin(a) * 0.075, 0))
    }
    const spokes = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(spokePts), line)
    w.add(spokes)
    wheels.push(w)
    g.add(w)
  }
  const frame = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.13, 0.08, 0),
      new THREE.Vector3(-0.03, 0.18, 0),
      new THREE.Vector3(0.08, 0.18, 0),
      new THREE.Vector3(0.13, 0.08, 0),
      new THREE.Vector3(0.02, 0.08, 0),
      new THREE.Vector3(-0.03, 0.18, 0),
      new THREE.Vector3(-0.05, 0.22, 0),
      new THREE.Vector3(0.06, 0.2, 0),
      new THREE.Vector3(0.08, 0.24, 0)
    ]),
    line
  )
  g.add(frame)
  const N = 24
  const curve = Array.from({ length: N }, (_, i) => {
    const x = -0.25 + (i / (N - 1)) * 0.5
    return new THREE.Vector3(x, 0.3 + 0.04 * Math.sin(i * 0.9) + (i / N) * 0.14, -0.12)
  })
  const chartGeo = new THREE.BufferGeometry().setFromPoints(curve)
  const chart = new THREE.Line(chartGeo, line)
  g.add(chart)
  return {
    group: g,
    materials: [mat, line],
    update(t) {
      wheels.forEach((w) => (w.rotation.z = -t * 4))
      chartGeo.setDrawRange(0, 2 + Math.floor(((t * 0.4) % 1) * (N - 2)))
      g.position.x = Math.sin(t * 0.5) * 0.04
    }
  }
}

function fallback(color: string): Model {
  const mat = holoMaterial(color)
  const geo = new THREE.TorusKnotGeometry(0.12, 0.035, 80, 10)
  const m = new THREE.Mesh(geo, mat)
  m.position.y = 0.2
  const g = new THREE.Group()
  g.add(m)
  return { group: g, materials: [mat], update: (t) => (m.rotation.y = t * 0.6) }
}

const MODELS: Record<string, (c: string) => Model> = {
  'azure-disk-resize-agent': cloudDisks,
  'fraud-detection-xgboost': cardScanner,
  'offline-rag-llama': docsBrain,
  'bike-demand-linear-regression': bikeChart
}
const COLORS = ['#22d3ee', '#f472b6', '#a78bfa', '#34d399']

const coneShader = {
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
varying vec2 vUv;
void main() {
  float a = (1.0 - vUv.y) * 0.18 * (0.75 + 0.25 * sin(vUv.y * 30.0 - uTime * 4.0));
  gl_FragColor = vec4(uColor * 1.5, a);
}`
}

/** Each project kiosk projects a small hologram of the project above its desk. */
export function HoloLab() {
  const models = useMemo(
    () =>
      projects.slice(0, layout.kiosks.length).map((p, i) => {
        const color = COLORS[i % COLORS.length]
        const model = (MODELS[p.slug] ?? fallback)(color)
        const cone = new THREE.ShaderMaterial({
          ...coneShader,
          uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 } },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending
        })
        return { model, cone, color }
      }),
    []
  )
  useEffect(
    () => () =>
      models.forEach(({ model, cone }) => {
        cone.dispose()
        model.materials.forEach((m) => m.dispose())
        model.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose())
      }),
    [models]
  )
  const spin = useRef<Array<THREE.Group | null>>([])
  useFrame((frame, delta) => {
    const t = frame.clock.elapsedTime
    const near = exploreStore.get().near
    models.forEach(({ model, cone }, i) => {
      const k = layout.kiosks[i]
      const d = Math.hypot(live.pos.x - k.pos[0], live.pos.z - k.pos[2])
      if (d > 30) return
      model.update(t)
      cone.uniforms.uTime.value = t
      const focus = near === `project-${i}` ? 1 : 0
      model.materials.forEach((m) => {
        const u = (m as THREE.ShaderMaterial).uniforms?.uFocus
        if (u) u.value = THREE.MathUtils.damp(u.value, focus, 5, Math.min(delta, 0.05))
      })
      const g = spin.current[i]
      if (g) {
        g.rotation.y = Math.sin(t * 0.3 + i) * 0.5
        g.scale.setScalar(THREE.MathUtils.damp(g.scale.x, focus ? 2.1 : 1.6, 5, Math.min(delta, 0.05)))
      }
    })
  })
  return (
    <>
      {models.map(({ model, cone }, i) => {
        const k = layout.kiosks[i]
        return (
          <group key={i} position={k.pos as [number, number, number]} rotation={[0, k.yaw, 0]}>
            <group position={[0, 1.08, 0.18]}>
              <mesh rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.05, 0.11, 24]} />
                <meshBasicMaterial color={new THREE.Color(COLORS[i % COLORS.length]).multiplyScalar(2)} />
              </mesh>
              <mesh position={[0, 0.3, 0]} material={cone}>
                <cylinderGeometry args={[0.36, 0.08, 0.6, 24, 1, true]} />
              </mesh>
            </group>
            <group
              ref={(el) => {
                spin.current[i] = el
              }}
              position={[0, 1.38, 0.18]}
              scale={1.6}
            >
              <primitive object={model.group} />
            </group>
          </group>
        )
      })}
    </>
  )
}
