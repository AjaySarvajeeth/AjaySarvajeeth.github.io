'use client'

import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef, useSyncExternalStore } from 'react'
import * as THREE from 'three'
import { DISTRICTS, PADS } from './districts'
import layout from './layout.json'
import { exitMap } from './sequences'
import { exploreStore } from './store'
import type { ThreeEvent } from '@react-three/fiber'
import { input } from './input'

/** A brass-and-neon telescope on the lookout deck, aimed at the island. */
export function Telescope() {
  const tube = useRef<THREE.Group>(null)
  const [x, y, z] = layout.telescope.pos
  const aim = Math.atan2(-x, -z)
  useFrame((frame) => {
    if (tube.current) tube.current.rotation.y = aim + Math.sin(frame.clock.elapsedTime * 0.2) * 0.25
  })
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return
    e.stopPropagation()
    input.target = { pos: [x + 0.9, y, z + 0.9], run: true, then: 'telescope' }
  }
  return (
    <group position={[x, y, z]} onClick={click}>
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2
        return (
          <mesh key={i} position={[Math.cos(a) * 0.25, 0.55, Math.sin(a) * 0.25]} rotation={[Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25]}>
            <cylinderGeometry args={[0.02, 0.025, 1.15, 6]} />
            <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.35} />
          </mesh>
        )
      })}
      <group ref={tube} position={[0, 1.15, 0]}>
        <group rotation={[0.45, 0, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.2]}>
            <cylinderGeometry args={[0.13, 0.08, 1.1, 20]} />
            <meshStandardMaterial color="#0f172a" metalness={0.85} roughness={0.25} emissive="#0c4a6e" emissiveIntensity={0.4} />
          </mesh>
          {[0.55, -0.2].map((zz) => (
            <mesh key={zz} position={[0, 0, zz + 0.2]}>
              <torusGeometry args={[zz > 0 ? 0.14 : 0.1, 0.012, 8, 32]} />
              <meshBasicMaterial color={[0.5, 2, 2.8]} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  )
}

/** In map mode: a clickable marker over each district; picking one teleports there. */
export function MapLabels() {
  const map = useSyncExternalStore(exploreStore.subscribe, () => exploreStore.get().map, () => false)
  if (!map) return null
  return (
    <>
      {layout.zones.map((zone) => {
        const d = DISTRICTS[zone.id]
        const pad = PADS.find((p) => p.district === zone.id)
        if (!d || !pad) return null
        return (
          <Html key={zone.id} position={[zone.center[0], 1, zone.center[1]]} center zIndexRange={[50, 40]}>
            <button
              type="button"
              onClick={() => exitMap(pad)}
              className="map-marker group flex flex-col items-center gap-1 whitespace-nowrap"
              style={{ ['--c' as string]: d.color }}
            >
              <span className="h-3 w-3 rounded-full ring-4 ring-[color:var(--c)]/30" style={{ background: d.color, boxShadow: `0 0 18px ${d.color}` }} />
              <span className="rounded-lg border border-white/15 bg-black/70 px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.2em] text-white backdrop-blur transition group-hover:border-[color:var(--c)] group-hover:text-[color:var(--c)]">
                {d.name}
              </span>
            </button>
          </Html>
        )
      })}
    </>
  )
}
