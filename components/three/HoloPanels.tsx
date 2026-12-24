'use client'

import { Float } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { agentPanel, fraudPanel, ragPanel } from './textures'

type PanelDef = {
  make: () => THREE.CanvasTexture
  position: [number, number, number]
  rotation: [number, number, number]
  width: number
}

// Each panel summarizes a real project from data/projects.ts.
// Layered in depth around the avatar so the stage stays compact next to the hero text.
const PANELS: PanelDef[] = [
  { make: agentPanel, position: [-1.02, 2.02, -0.75], rotation: [0, 0.32, 0], width: 0.95 },
  { make: fraudPanel, position: [1.08, 1.78, -0.5], rotation: [0, -0.32, 0], width: 0.86 },
  { make: ragPanel, position: [0.98, 0.72, 0.45], rotation: [0, -0.36, 0], width: 0.8 }
]

export function HoloPanels({ animate }: { animate: boolean }) {
  const textures = useMemo(() => PANELS.map((p) => p.make()), [])
  useEffect(() => () => textures.forEach((t) => t.dispose()), [textures])
  // Narrow (portrait) canvases: pull panels in and shrink them so they stay in frame
  const compact = useThree((s) => s.size.width / s.size.height < 1.15)
  const spread = compact ? 0.82 : 1
  const scale = compact ? 0.78 : 1

  return (
    <>
      {PANELS.map((p, i) => {
        const tex = textures[i]
        const img = tex.image as HTMLCanvasElement
        const height = p.width * (img.height / img.width)
        return (
          <Float
            key={i}
            position={[p.position[0] * spread, p.position[1], p.position[2]]}
            rotation={p.rotation}
            scale={scale}
            enabled={animate}
            speed={1.3 + i * 0.2}
            rotationIntensity={0.2}
            floatIntensity={0.4}
            floatingRange={[-0.04, 0.04]}
          >
            <mesh>
              <planeGeometry args={[p.width, height]} />
              <meshBasicMaterial
                map={tex}
                transparent
                toneMapped={false}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          </Float>
        )
      })}
    </>
  )
}
