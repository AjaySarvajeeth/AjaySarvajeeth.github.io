'use client'

import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { world } from './world'

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

const fragmentShader = /* glsl */ `
uniform vec4 uRect;
uniform vec2 uFeather;
uniform float uBase;
uniform float uOut;
varying vec2 vUv;
void main() {
  float inX = smoothstep(uRect.x - uFeather.x, uRect.x + uFeather.x, vUv.x)
            * (1.0 - smoothstep(uRect.z - uFeather.x, uRect.z + uFeather.x, vUv.x));
  float inY = smoothstep(uRect.y - uFeather.y, uRect.y + uFeather.y, vUv.y)
            * (1.0 - smoothstep(uRect.w - uFeather.y, uRect.w + uFeather.y, vUv.y));
  float a = clamp(uBase + uOut * (1.0 - inX * inY), 0.0, 0.9);
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}`

/**
 * Screen-space darkening drawn over the scene: uniform behind text-heavy sections, and a
 * "spotlight" that keeps the active slot (avatar, galaxy) bright while dimming everything else.
 */
export function Veil() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
          uFeather: { value: new THREE.Vector2(0.12, 0.08) },
          uBase: { value: 0 },
          uOut: { value: 0 }
        },
        transparent: true,
        depthTest: false,
        depthWrite: false
      }),
    []
  )
  useEffect(() => () => material.dispose(), [material])

  useFrame(() => {
    const u = material.uniforms
    u.uRect.value.copy(world.veilRect)
    u.uBase.value = world.params.veilBase
    u.uOut.value = world.params.veilOut
    u.uFeather.value.set(world.compact ? 0.05 : 0.12, world.compact ? 0.06 : 0.08)
  })

  return (
    <mesh frustumCulled={false} renderOrder={1000} material={material}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  )
}
