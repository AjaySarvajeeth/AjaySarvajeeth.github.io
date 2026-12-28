'use client'

import { Trail } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, useSyncExternalStore } from 'react'
import * as THREE from 'three'
import { getGlowTexture } from '@/components/three/textures'
import { exploreStore } from './store'

function deckShape() {
  const s = new THREE.Shape()
  const L = 0.62
  const W = 0.2
  s.moveTo(-L + W, -W)
  s.lineTo(L - W, -W)
  s.quadraticCurveTo(L, -W, L, 0)
  s.quadraticCurveTo(L, W, L - W, W)
  s.lineTo(-L + W, W)
  s.quadraticCurveTo(-L, W, -L, 0)
  s.quadraticCurveTo(-L, -W, -L + W, -W)
  return s
}

/** Hoverboard under the avatar's feet; its front points along local +z (the avatar's facing). */
export function Hoverboard() {
  const glow = useMemo(getGlowTexture, [])
  const riding = useSyncExternalStore(
    exploreStore.subscribe,
    () => exploreStore.get().board,
    () => false
  )
  const deck = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(deckShape(), {
      depth: 0.05,
      bevelEnabled: true,
      bevelSize: 0.015,
      bevelThickness: 0.015,
      bevelSegments: 2
    })
    g.rotateX(Math.PI / 2)
    g.rotateY(Math.PI / 2)
    g.translate(0, 0.025, 0)
    return g
  }, [])
  const edge = useMemo(() => {
    const pts = deckShape()
      .getPoints(40)
      .map((p) => new THREE.Vector3(p.y, 0.035, p.x))
    return new THREE.BufferGeometry().setFromPoints(pts)
  }, [])
  const tail = useRef<THREE.Mesh>(null)
  const flames = useRef<THREE.Sprite[]>([])
  useFrame((frame) => {
    const t = frame.clock.elapsedTime
    flames.current.forEach((f, i) => f && f.scale.setScalar(0.32 + Math.sin(t * 30 + i * 2) * 0.05))
  })

  return (
    <group>
      <mesh geometry={deck}>
        <meshStandardMaterial color="#0b1220" metalness={0.7} roughness={0.3} emissive="#0e7490" emissiveIntensity={0.25} />
      </mesh>
      <line>
        <primitive object={edge} attach="geometry" />
        <lineBasicMaterial color={[0.6, 2.6, 3]} />
      </line>
      {/* Underglow */}
      <sprite position={[0, -0.08, 0]} scale={[1.6, 1.6, 1]}>
        <spriteMaterial map={glow} color="#22d3ee" transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0.55} />
      </sprite>
      {[-0.1, 0.1].map((x, i) => (
        <sprite
          key={x}
          ref={(el) => {
            if (el) flames.current[i] = el
          }}
          position={[x, 0.03, -0.66]}
        >
          <spriteMaterial map={glow} color="#a5f3fc" transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0.9} />
        </sprite>
      ))}
      {riding ? (
        <Trail width={0.9} length={6} color="#22d3ee" attenuation={(w) => w * w} decay={1.4}>
          <mesh ref={tail} position={[0, 0.03, -0.62]} visible={false}>
            <boxGeometry args={[0.01, 0.01, 0.01]} />
          </mesh>
        </Trail>
      ) : null}
    </group>
  )
}
