'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { createGlowPointsMaterial, mulberry32, syncPointScale } from './glowPoints'
import { ACCENT } from './textures'
import { world } from './world'

// A deep network laid out along -z: the camera flies through it between the hero and the skill
// galaxy, while pulses run layer to layer like a forward pass.
const LAYERS = [
  { z: -3.0, n: 10, r: 1.5 },
  { z: -6.6, n: 16, r: 2.2 },
  { z: -10.2, n: 18, r: 2.6 },
  { z: -13.8, n: 18, r: 2.6 },
  { z: -17.4, n: 14, r: 2.1 },
  { z: -21.0, n: 8, r: 1.3 }
]
const CENTER_Y = 1.25
const FANOUT = 3
const PULSES = 64
const GOLDEN = Math.PI * (3 - Math.sqrt(5))

type Pulse = { edge: number; t: number; speed: number }

function buildNetwork() {
  const rand = mulberry32(7)
  const nodes: THREE.Vector3[] = []
  const layerOf: number[] = []
  const start: number[] = []
  LAYERS.forEach((layer, l) => {
    start.push(nodes.length)
    for (let i = 0; i < layer.n; i++) {
      const r = layer.r * Math.sqrt((i + 0.5) / layer.n)
      const a = i * GOLDEN + l * 0.7
      nodes.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r * 0.82, layer.z))
      layerOf.push(l)
    }
  })

  const edges: Array<[number, number]> = []
  const outgoing: number[][] = nodes.map(() => [])
  for (let l = 0; l < LAYERS.length - 1; l++) {
    const next = Array.from({ length: LAYERS[l + 1].n }, (_, i) => start[l + 1] + i)
    for (let i = 0; i < LAYERS[l].n; i++) {
      const from = start[l] + i
      const picks = [...next].sort(() => rand() - 0.5).slice(0, FANOUT)
      for (const to of picks) {
        outgoing[from].push(edges.length)
        edges.push([from, to])
      }
    }
  }
  const inputEdges = edges.map((_, i) => i).filter((i) => layerOf[edges[i][0]] === 0)
  return { nodes, layerOf, edges, outgoing, inputEdges }
}

export function DeepNet({ animate }: { animate: boolean }) {
  const net = useMemo(buildNetwork, [])
  const gl = useThree((s) => s.gl)
  const group = useRef<THREE.Group>(null)

  const baseColors = useMemo(() => {
    const cyan = new THREE.Color(ACCENT.cyan)
    const violet = new THREE.Color(ACCENT.violet)
    return net.nodes.map((_, i) => cyan.clone().lerp(violet, net.layerOf[i] / (LAYERS.length - 1)))
  }, [net])

  const { edgeGeo, nodeGeo, pulseGeo } = useMemo(() => {
    const pos = new Float32Array(net.edges.length * 6)
    const col = new Float32Array(net.edges.length * 6)
    net.edges.forEach(([a, b], i) => {
      net.nodes[a].toArray(pos, i * 6)
      net.nodes[b].toArray(pos, i * 6 + 3)
      baseColors[a].toArray(col, i * 6)
      baseColors[b].toArray(col, i * 6 + 3)
    })
    const edgeGeo = new THREE.BufferGeometry()
    edgeGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    edgeGeo.setAttribute('color', new THREE.BufferAttribute(col, 3))

    const nodeGeo = new THREE.BufferGeometry()
    const nodePos = new Float32Array(net.nodes.length * 3)
    net.nodes.forEach((n, i) => n.toArray(nodePos, i * 3))
    nodeGeo.setAttribute('position', new THREE.BufferAttribute(nodePos, 3))
    nodeGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(net.nodes.length * 3), 3))
    nodeGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(net.nodes.length).fill(0.24), 1))

    const pulseGeo = new THREE.BufferGeometry()
    pulseGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PULSES * 3), 3))
    pulseGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(PULSES * 3).fill(0.9), 3))
    pulseGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(PULSES).fill(0.14), 1))
    return { edgeGeo, nodeGeo, pulseGeo }
  }, [net, baseColors])

  const nodeMat = useMemo(() => createGlowPointsMaterial({ near: 0.6, far: 40 }), [])
  const pulseMat = useMemo(() => createGlowPointsMaterial({ near: 0.6, far: 40 }), [])
  const lineMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      }),
    []
  )
  useEffect(
    () => () => {
      ;[edgeGeo, nodeGeo, pulseGeo].forEach((g) => g.dispose())
      ;[nodeMat, pulseMat, lineMat].forEach((m) => m.dispose())
    },
    [edgeGeo, nodeGeo, pulseGeo, nodeMat, pulseMat, lineMat]
  )

  const activation = useRef(new Float32Array(net.nodes.length))
  const pulses = useRef<Pulse[]>(
    Array.from({ length: PULSES }, (_, i) => ({
      edge: net.inputEdges[i % net.inputEdges.length],
      t: (i * 0.37) % 1,
      speed: 0.45 + ((i * 0.61) % 1) * 0.5
    }))
  )
  const tmp = useMemo(() => new THREE.Color(), [])

  useFrame((state, delta) => {
    const level = world.params.net
    const g = group.current
    if (!g) return
    g.visible = level > 0.01
    if (!g.visible) return
    const dt = Math.min(delta, 0.05)
    const act = activation.current
    syncPointScale(nodeMat, gl)
    syncPointScale(pulseMat, gl)

    if (animate) {
      const pos = pulseGeo.getAttribute('position') as THREE.BufferAttribute
      pulses.current.forEach((p, i) => {
        p.t += dt * p.speed
        if (p.t >= 1) {
          const to = net.edges[p.edge][1]
          act[to] = 1
          const next = net.outgoing[to]
          if (next.length) {
            p.edge = next[Math.floor(Math.random() * next.length)]
          } else {
            p.edge = net.inputEdges[Math.floor(Math.random() * net.inputEdges.length)]
            act[net.edges[p.edge][0]] = 1
          }
          p.t = 0
        }
        const a = net.nodes[net.edges[p.edge][0]]
        const b = net.nodes[net.edges[p.edge][1]]
        pos.setXYZ(i, a.x + (b.x - a.x) * p.t, a.y + (b.y - a.y) * p.t, a.z + (b.z - a.z) * p.t)
      })
      pos.needsUpdate = true
      for (let i = 0; i < act.length; i++) act[i] = Math.max(0, act[i] - dt * 1.4)
      g.rotation.z = state.clock.elapsedTime * 0.02
    }

    lineMat.opacity = 0.16 * level
    nodeMat.uniforms.uOpacity.value = level
    pulseMat.uniforms.uOpacity.value = level
    const col = nodeGeo.getAttribute('color') as THREE.BufferAttribute
    for (let i = 0; i < act.length; i++) {
      tmp.copy(baseColors[i]).multiplyScalar(0.5 + act[i] * 1.3)
      col.setXYZ(i, tmp.r, tmp.g, tmp.b)
    }
    col.needsUpdate = true
  })

  return (
    <group ref={group} position={[0, CENTER_Y, 0]}>
      <lineSegments geometry={edgeGeo} material={lineMat} frustumCulled={false} />
      <points geometry={nodeGeo} material={nodeMat} frustumCulled={false} />
      {animate ? <points geometry={pulseGeo} material={pulseMat} frustumCulled={false} /> : null}
    </group>
  )
}
