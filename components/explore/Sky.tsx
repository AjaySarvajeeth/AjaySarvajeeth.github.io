'use client'

import { Sparkles, Stars } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

const skyShader = {
  vertexShader: /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
varying vec3 vDir;
void main() {
  float y = vDir.y;
  // Neon dusk: navy overhead, indigo lower down, a magenta afterglow on the horizon that warms towards
  // the sunset side (behind the project kiosks, -z), dark violet below the island
  vec3 top = vec3(0.006, 0.01, 0.035);
  vec3 mid = vec3(0.022, 0.016, 0.055);
  vec3 col = mix(mid, top, smoothstep(0.0, 0.65, y));
  float sunset = pow(max(dot(normalize(vDir.xz + 1e-4), vec2(0.0, -1.0)), 0.0), 2.0);
  float glow = exp(-abs(y - 0.02) * 8.0);
  col += mix(vec3(0.075, 0.025, 0.085), vec3(0.2, 0.07, 0.06), sunset) * glow * (0.5 + 0.6 * sunset);
  col = mix(col, vec3(0.018, 0.008, 0.035), smoothstep(-0.05, -0.6, y));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`
}

/** Dusk sky, stars, fireflies, the scene lights, and a soft studio environment for the avatar's materials. */
export function Sky({ lite }: { lite: boolean }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const material = useMemo(
    () => new THREE.ShaderMaterial({ ...skyShader, side: THREE.BackSide, depthWrite: false, fog: false }),
    []
  )
  useEffect(() => () => material.dispose(), [material])

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const env = pmrem.fromScene(room, 0.04).texture
    scene.environment = env
    scene.environmentIntensity = 0.45
    return () => {
      scene.environment = null
      env.dispose()
      room.dispose()
      pmrem.dispose()
    }
  }, [gl, scene])

  return (
    <>
      <mesh material={material} renderOrder={-1}>
        <sphereGeometry args={[180, 32, 16]} />
      </mesh>
      <Stars radius={140} depth={40} count={lite ? 1500 : 4000} factor={4} saturation={0} fade speed={0.5} />
      {/* Fireflies drifting over the grass */}
      <Sparkles count={lite ? 60 : 140} scale={[52, 3, 52]} position={[0, 1.4, 0]} size={3.2} speed={0.35} opacity={0.85} color="#e8f99a" noise={1.2} />
      <ambientLight intensity={0.3} color="#b8b4ff" />
      <hemisphereLight args={['#8c9cff', '#3b2a1c', 0.85]} />
      <directionalLight position={[-14, 22, 10]} intensity={1.0} color="#c9d4ff" />
      <directionalLight position={[0, 5, -40]} intensity={0.45} color="#ff9b7a" />
    </>
  )
}
