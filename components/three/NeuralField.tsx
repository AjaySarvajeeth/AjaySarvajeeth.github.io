'use client'

import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sceneState } from './sceneState'
import { ACCENT, getGlowTexture } from './textures'

// A small MLP drawn behind the avatar; pulses travel layer to layer like a forward pass.
const LAYERS = [4, 6, 7, 6, 3]
const PULSES = 18
const WIDTH = 4.6

type Pulse = { edge: number; t: number; speed: number }

function buildNetwork() {
  const nodes: THREE.Vector3[] = []
  const layerOf: number[] = []
  const layerStart: number[] = []
  LAYERS.forEach((count, l) => {
    layerStart.push(nodes.length)
    const x = -WIDTH / 2 + (l / (LAYERS.length - 1)) * WIDTH
    // Curve the network around the avatar: the middle sits further back than the edges
    const z = -1.6 - Math.cos((x / WIDTH) * Math.PI) * 0.6
    for (let i = 0; i < count; i++) {
      nodes.push(new THREE.Vector3(x, 1.3 + (i - (count - 1) / 2) * 0.34, z))
      layerOf.push(l)
    }
  })

  const edges: Array<[number, number]> = []
  const outgoing: number[][] = nodes.map(() => [])
  for (let l = 0; l < LAYERS.length - 1; l++) {
    for (let a = 0; a < LAYERS[l]; a++) {
      for (let b = 0; b < LAYERS[l + 1]; b++) {
        const from = layerStart[l] + a
        outgoing[from].push(edges.length)
        edges.push([from, layerStart[l + 1] + b])
      }
    }
  }
  const inputEdges = edges.map((_, i) => i).filter((i) => layerOf[edges[i][0]] === 0)
  return { nodes, layerOf, edges, outgoing, inputEdges }
}

export function NeuralField({ animate }: { animate: boolean }) {
  const net = useMemo(buildNetwork, [])
  const glow = useMemo(getGlowTexture, [])
  const group = useRef<THREE.Group>(null)
  const lineMaterial = useRef<THREE.LineBasicMaterial>(null)

  const baseColors = useMemo(() => {
    const cyan = new THREE.Color(ACCENT.cyan)
    const violet = new THREE.Color(ACCENT.violet)
    return net.nodes.map((_, i) => cyan.clone().lerp(violet, net.layerOf[i] / (LAYERS.length - 1)))
  }, [net])

  const edgeGeo = useMemo(() => {
    const pos = new Float32Array(net.edges.length * 6)
    const col = new Float32Array(net.edges.length * 6)
    net.edges.forEach(([a, b], i) => {
      net.nodes[a].toArray(pos, i * 6)
      net.nodes[b].toArray(pos, i * 6 + 3)
      baseColors[a].toArray(col, i * 6)
      baseColors[b].toArray(col, i * 6 + 3)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return g
  }, [net, baseColors])

  const nodeGeo = useMemo(() => {
    const pos = new Float32Array(net.nodes.length * 3)
    net.nodes.forEach((n, i) => n.toArray(pos, i * 3))
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(net.nodes.length * 3), 3))
    return g
  }, [net])

  const pulseGeo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PULSES * 3), 3))
    return g
  }, [])

  const activation = useRef(new Float32Array(net.nodes.length))
  const pulses = useRef<Pulse[]>(
    Array.from({ length: PULSES }, () => ({
      edge: Math.floor(Math.random() * net.edges.length),
      t: Math.random(),
      speed: 0.45 + Math.random() * 0.5
    }))
  )
  const tmp = useMemo(() => new THREE.Color(), [])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const act = activation.current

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
      for (let i = 0; i < act.length; i++) act[i] = Math.max(0, act[i] - dt * 1.6)
      if (group.current) group.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.15) * 0.05
    }

    // Expand and fade out as the hero scrolls away
    const fade = 1 - sceneState.scroll * 0.85
    group.current?.scale.setScalar(1 + sceneState.scroll * 0.6)
    if (lineMaterial.current) lineMaterial.current.opacity = 0.14 * fade

    const col = nodeGeo.getAttribute('color') as THREE.BufferAttribute
    for (let i = 0; i < act.length; i++) {
      tmp.copy(baseColors[i]).multiplyScalar((0.45 + act[i] * 1.2) * fade)
      col.setXYZ(i, tmp.r, tmp.g, tmp.b)
    }
    col.needsUpdate = true
  })

  return (
    <group ref={group}>
      <lineSegments geometry={edgeGeo}>
        <lineBasicMaterial
          ref={lineMaterial}
          vertexColors
          transparent
          opacity={0.14}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </lineSegments>
      <points geometry={nodeGeo}>
        <pointsMaterial
          map={glow}
          size={0.24}
          vertexColors
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      {animate ? (
        <points geometry={pulseGeo}>
          <pointsMaterial
            map={glow}
            size={0.14}
            color="#e0fbff"
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      ) : null}
    </group>
  )
}
