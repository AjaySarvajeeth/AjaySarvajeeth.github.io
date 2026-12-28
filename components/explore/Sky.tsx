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
  // Deep violet glow below the island, a faint cyan haze on the horizon, black overhead
  vec3 below = vec3(0.05, 0.02, 0.1) * smoothstep(0.1, -0.7, y);
  vec3 horizon = vec3(0.02, 0.06, 0.09) * exp(-abs(y) * 9.0);
  float band = smoothstep(0.6, 0.0, abs(vDir.x * 0.6 + vDir.z * 0.8 - 0.2)) * smoothstep(0.5, 0.0, abs(y - 0.18));
  vec3 nebula = vec3(0.06, 0.03, 0.1) * band;
  gl_FragColor = vec4(below + horizon + nebula, 1.0);
}`
}

/** Space backdrop, starfield, drifting motes, and a soft studio environment for the avatar's materials. */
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
      <Sparkles count={lite ? 50 : 120} scale={[56, 7, 56]} position={[0, 3.5, 0]} size={2.2} speed={0.25} opacity={0.6} color="#67e8f9" />
      <ambientLight intensity={0.35} />
      <hemisphereLight args={['#7dd3fc', '#1e1b4b', 0.7]} />
      <directionalLight position={[-14, 22, 10]} intensity={1.1} color="#c7d7ff" />
    </>
  )
}
