'use client'

import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { sound } from '@/components/sound/engine'
import layout from './layout.json'
import { exploreStore, live } from './store'
import { GROUPS } from './World'

const COLORS = ['#22d3ee', '#a78bfa', '#f472b6', '#34d399', '#fbbf24']

const vertexShader = /* glsl */ `
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`

// Dark glass faces with glowing edges and a faint inner grid
const fragmentShader = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
varying vec2 vUv;
#include <fog_pars_fragment>
void main() {
  vec2 d = abs(vUv - 0.5) * 2.0;
  float e = max(d.x, d.y);
  float edge = smoothstep(0.82, 0.97, e);
  vec2 g = abs(fract(vUv * 4.0) - 0.5);
  float grid = smoothstep(0.47, 0.5, max(g.x, g.y)) * 0.18;
  float pulse = 0.85 + 0.15 * sin(uTime * 2.0 + vUv.y * 6.0);
  vec3 col = vec3(0.02, 0.03, 0.05) + uColor * (edge * 2.6 * pulse + grid + 0.05);
  gl_FragColor = vec4(col, 1.0);
  #include <fog_fragment>
}`

function Cube({ start, size, color, index }: { start: number[]; size: number; color: string; index: number }) {
  const body = useRef<RapierRigidBody>(null)
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, ...THREE.UniformsLib.fog },
        fog: true
      }),
    [color]
  )
  useEffect(() => () => material.dispose(), [material])
  const s = useRef({ gone: 0, kicked: 0 })

  useFrame((frame) => {
    material.uniforms.uTime.value = frame.clock.elapsedTime + index
    const b = body.current
    if (!b) return
    const p = b.translation()
    // Running into a cube kicks it along your direction of travel (the controller's own contact
    // push is too gentle to ever get one off the island)
    const t = frame.clock.elapsedTime
    const speed = Math.hypot(live.vel.x, live.vel.z)
    const dx = p.x - live.pos.x
    const dz = p.z - live.pos.z
    const reach = size / 2 + 0.5
    if (speed > 0.6 && t - s.current.kicked > 0.25 && Math.abs(p.y - live.pos.y - size / 2) < 1 && Math.hypot(dx, dz) < reach) {
      const ux = live.vel.x / speed
      const uz = live.vel.z / speed
      if (dx * ux + dz * uz > 0) {
        s.current.kicked = t
        const m = b.mass()
        const k = m * (1.2 + speed * 0.9)
        b.applyImpulse({ x: ux * k, y: m * (0.6 + speed * 0.25), z: uz * k }, true)
        b.applyTorqueImpulse({ x: uz * m * 0.08, y: 0, z: -ux * m * 0.08 }, true)
        sound.play('tick')
      }
    }
    if (p.y < -4 && !s.current.gone) {
      s.current.gone = frame.clock.elapsedTime
      sound.play('whoosh')
      exploreStore.unlock('void')
    }
    // Respawn a fallen cube back where it started after a moment
    if (s.current.gone && frame.clock.elapsedTime - s.current.gone > 3) {
      s.current.gone = 0
      b.setTranslation({ x: start[0], y: size / 2 + 2, z: start[2] }, true)
      b.setLinvel({ x: 0, y: 0, z: 0 }, true)
      b.setAngvel({ x: 0, y: 0, z: 0 }, true)
    }
  })

  return (
    <RigidBody
      ref={body}
      colliders={false}
      position={[start[0], size / 2 + 0.01, start[2]]}
      rotation={[0, index * 0.7, 0]}
      linearDamping={0.25}
      angularDamping={0.4}
      ccd
    >
      <CuboidCollider args={[size / 2, size / 2, size / 2]} density={0.3} friction={0.35} collisionGroups={GROUPS.cube} />
      <mesh material={material}>
        <boxGeometry args={[size, size, size]} />
      </mesh>
    </RigidBody>
  )
}

/** Pushable "data cubes" scattered around the plaza; shove one off the edge for an achievement. */
export function Cubes() {
  return (
    <>
      {layout.cubes.map((p, i) => (
        <Cube key={i} index={i} start={p} size={0.55 + (i % 3) * 0.17} color={COLORS[i % COLORS.length]} />
      ))}
    </>
  )
}
