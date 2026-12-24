'use client'

import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { ACCENT, getGlowTexture, makeDashedRingTexture } from './textures'

/** Glowing platform under the avatar, plus a soft blob shadow (cheaper than real-time shadows). */
export function Pedestal({ animate }: { animate: boolean }) {
  const glow = useMemo(getGlowTexture, [])
  const dashed = useMemo(makeDashedRingTexture, [])
  useEffect(() => () => dashed.dispose(), [dashed])
  const ring = useRef<THREE.Mesh>(null)

  useFrame((_, delta) => {
    if (animate && ring.current) ring.current.rotation.z += Math.min(delta, 0.05) * 0.25
  })

  return (
    <group rotation={[-Math.PI / 2, 0, 0]}>
      <mesh position={[0, 0, 0.001]} renderOrder={0}>
        <circleGeometry args={[0.95, 64]} />
        <meshBasicMaterial color="#070d1a" transparent opacity={0.7} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0, 0.004]} renderOrder={2}>
        <planeGeometry args={[1.5, 1.5]} />
        <meshBasicMaterial map={glow} color="#000000" transparent opacity={0.85} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0, 0.002]} renderOrder={3}>
        <ringGeometry args={[0.93, 0.955, 96]} />
        <meshBasicMaterial color={ACCENT.cyan} toneMapped={false} transparent opacity={0.9} />
      </mesh>
      <mesh ref={ring} position={[0, 0, 0.003]} renderOrder={4}>
        <planeGeometry args={[2.5, 2.5]} />
        <meshBasicMaterial
          map={dashed}
          color={ACCENT.violet}
          transparent
          opacity={0.5}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <mesh renderOrder={1}>
        <planeGeometry args={[3.4, 3.4]} />
        <meshBasicMaterial
          map={glow}
          color={ACCENT.cyan}
          transparent
          opacity={0.3}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  )
}
