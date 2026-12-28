'use client'

import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import layout from './layout.json'

const vertexShader = /* glsl */ `
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`

// Light races north through the arches: the direction of time (oldest role at the south end)
const fragmentShader = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
varying vec3 vWorld;
#include <fog_pars_fragment>
void main() {
  float x = fract(-vWorld.z / 9.0 - uTime * 0.6);
  float pulse = pow(1.0 - x, 10.0);
  float shimmer = 0.75 + 0.25 * sin(vWorld.y * 12.0 + uTime * 3.0);
  gl_FragColor = vec4(uColor * (0.35 + 3.2 * pulse) * shimmer, 1.0);
  #include <fog_fragment>
}`

/** Arches of light over the experience walkway, turning it into a tunnel through time. */
export function TimeTunnel() {
  const { geometry, material } = useMemo(() => {
    const wk = layout.walkway
    const cx = (wk.x[0] + wk.x[1]) / 2
    const gates = layout.gates.map((g) => g.pos[2])
    const parts: THREE.BufferGeometry[] = []
    for (let z = wk.z[0] + 0.5; z <= wk.z[1] - 0.5; z += 1.5) {
      if (gates.some((g) => Math.abs(g - z) < 0.7)) continue
      const arch = new THREE.TorusGeometry(3.25, 0.028, 6, 48, Math.PI)
      arch.translate(cx, 0, z)
      parts.push(arch)
    }
    const geometry = mergeGeometries(parts)
    parts.forEach((p) => p.dispose())
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color('#2dd4bf') }, ...THREE.UniformsLib.fog },
      fog: true
    })
    return { geometry, material }
  }, [])
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material]
  )
  useFrame((frame) => (material.uniforms.uTime.value = frame.clock.elapsedTime))
  return <mesh geometry={geometry} material={material} />
}
