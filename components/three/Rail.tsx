'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { createGlowPointsMaterial, syncPointScale } from './glowPoints'
import { ACCENT, getGlowTexture } from './textures'
import { world } from './world'

const RAIL_X = -1.4
const RAIL_Y = 0.55
const Z0 = -37
const Z1 = -64
/** One gate per role in the Experience section, newest first (the camera meets them in that order) */
const GATES = [-42, -46.5, -51, -55.5]
const PACKETS = 14

/** A glowing timeline track the camera follows through the Experience and Certifications sections. */
export function Rail({ animate }: { animate: boolean }) {
  const gl = useThree((s) => s.gl)
  const group = useRef<THREE.Group>(null)
  const glow = useMemo(getGlowTexture, [])

  const railGeo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([RAIL_X, RAIL_Y, Z0, RAIL_X, RAIL_Y, Z1]), 3))
    const a = new THREE.Color(ACCENT.cyan)
    const b = new THREE.Color(ACCENT.violet)
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array([a.r, a.g, a.b, b.r, b.g, b.b]), 3))
    return g
  }, [])
  const railMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      }),
    []
  )

  const packets = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PACKETS * 3), 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(PACKETS * 3).fill(0.85), 3))
    g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(PACKETS).fill(0.16), 1))
    return g
  }, [])
  const packetMat = useMemo(() => createGlowPointsMaterial({ near: 0.5, far: 30 }), [])

  const gateMats = useMemo(
    () =>
      GATES.map(
        (_, i) =>
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(ACCENT.cyan).lerp(new THREE.Color(ACCENT.violet), i / (GATES.length - 1)),
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            toneMapped: false
          })
      ),
    []
  )
  const haloMats = useMemo(
    () =>
      gateMats.map(
        (m) =>
          new THREE.SpriteMaterial({
            map: glow,
            color: m.color,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending
          })
      ),
    [gateMats, glow]
  )
  useEffect(
    () => () => {
      railGeo.dispose()
      railMat.dispose()
      packets.dispose()
      packetMat.dispose()
      gateMats.forEach((m) => m.dispose())
      haloMats.forEach((m) => m.dispose())
    },
    [railGeo, railMat, packets, packetMat, gateMats, haloMats]
  )
  const gates = useRef<Array<THREE.Mesh | null>>([])

  useFrame((state) => {
    const level = world.params.rail
    const g = group.current
    if (!g) return
    g.visible = level > 0.01
    if (!g.visible) return
    syncPointScale(packetMat, gl)
    const t = state.clock.elapsedTime
    railMat.opacity = 0.55 * level
    packetMat.uniforms.uOpacity.value = level
    gateMats.forEach((m, i) => (m.opacity = (0.55 + 0.25 * Math.sin(t * 1.6 + i)) * level))
    haloMats.forEach((m) => (m.opacity = 0.35 * level))
    if (!animate) return
    gates.current.forEach((gate, i) => gate && (gate.rotation.z = t * (i % 2 ? -0.4 : 0.4)))
    const pos = packets.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < PACKETS; i++) {
      const u = (t * 0.06 + i / PACKETS) % 1
      pos.setXYZ(i, RAIL_X, RAIL_Y, Z0 + (Z1 - Z0) * u)
    }
    pos.needsUpdate = true
  })

  return (
    <group ref={group}>
      <lineSegments geometry={railGeo} material={railMat} frustumCulled={false} />
      <points geometry={packets} material={packetMat} frustumCulled={false} />
      {GATES.map((z, i) => (
        <group key={z} position={[RAIL_X, RAIL_Y, z]}>
          <mesh
            ref={(el) => {
              gates.current[i] = el
            }}
            material={gateMats[i]}
          >
            <ringGeometry args={[0.46, 0.5, 6, 1]} />
          </mesh>
          <sprite material={haloMats[i]} scale={[1.6, 1.6, 1]} />
        </group>
      ))}
    </group>
  )
}
