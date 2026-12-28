'use client'

import { useLoader, useFrame } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mulberry32 } from '@/components/three/glowPoints'
import { live } from './store'
import { setGrassMask } from './surface'

const MASK_URL = '/models/world/grass-mask.png'
const LIGHT_URL = '/models/world/ground-light.webp'
// Must match EXTENT and LM_SCALE in scripts/world/build_world.py
const EXTENT = 32
const LM_SCALE = 4

const vertexShader = /* glsl */ `
attribute vec4 aBlade; // x, z, yaw, height
attribute float aTint;
uniform float uTime;
uniform vec2 uPlayer;
uniform sampler2D uLight;
uniform float uExtent;
uniform float uScale;
varying float vT;
varying float vTint;
varying vec3 vLight;
#include <fog_pars_vertex>
void main() {
  float t = position.y;
  float c = cos(aBlade.z);
  float s = sin(aBlade.z);
  vec2 base = aBlade.xy;
  float wind = sin(uTime * 1.7 + base.x * 0.35 + base.y * 0.25) * 0.5 + sin(uTime * 3.1 + base.x * 1.3 - base.y * 0.9) * 0.2;
  vec2 bend = vec2(0.55, 0.35) * wind * 0.35;
  // Blades lean away from the player's feet
  vec2 d = base - uPlayer;
  float dl = length(d);
  float push = smoothstep(1.1, 0.0, dl);
  bend += (dl > 0.001 ? d / dl : vec2(0.0)) * push * 0.9;
  float k = t * t;
  vec3 wp = vec3(
    base.x + position.x * c + bend.x * k * aBlade.w,
    t * aBlade.w * (1.0 - 0.4 * push * k),
    base.y - position.x * s + bend.y * k * aBlade.w
  );
  vT = t;
  vTint = aTint;
  // Same baked lighting as the ground underneath (lamp pools, shadows)
  vLight = texture2D(uLight, (base + uExtent) / (2.0 * uExtent)).rgb * uScale;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`

const fragmentShader = /* glsl */ `
varying float vT;
varying float vTint;
varying vec3 vLight;
#include <fog_pars_fragment>
void main() {
  vec3 root = vec3(0.018, 0.04, 0.014);
  vec3 tip = vec3(0.07, 0.12, 0.035);
  vec3 col = mix(root, tip, vT) * (0.8 + 0.4 * vTint);
  col *= vLight + 0.05;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

function bladeGeometry() {
  const w = 0.035
  const pts = [-w, 0, w, 0, -w * 0.8, 0.33, w * 0.8, 0.33, -w * 0.5, 0.66, w * 0.5, 0.66, 0, 1]
  const position = new Float32Array(21)
  for (let i = 0; i < 7; i++) {
    position[i * 3] = pts[i * 2]
    position[i * 3 + 1] = pts[i * 2 + 1]
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 4, 5, 6])
  return g
}

/** Instanced grass across every grassy part of the island (from the mask the world build writes). */
export function Grass({ count }: { count: number }) {
  const mask = useLoader(THREE.ImageLoader, MASK_URL)
  const light = useTexture(LIGHT_URL)

  const geometry = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = mask.width
    c.height = mask.height
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(mask, 0, 0)
    const px = ctx.getImageData(0, 0, c.width, c.height).data
    setGrassMask(px, c.width, c.height)
    const rand = mulberry32(11)
    const blades = new Float32Array(count * 4)
    const tint = new Float32Array(count)
    let n = 0
    for (let tries = 0; n < count && tries < count * 8; tries++) {
      const u = rand()
      const v = rand()
      const i = (Math.floor(v * c.height) * c.width + Math.floor(u * c.width)) * 4
      if (px[i] < 128) continue
      blades[n * 4] = -EXTENT + u * 2 * EXTENT
      blades[n * 4 + 1] = -EXTENT + v * 2 * EXTENT
      blades[n * 4 + 2] = rand() * Math.PI * 2
      blades[n * 4 + 3] = 0.22 + rand() * rand() * 0.38
      tint[n] = rand()
      n++
    }
    const g = bladeGeometry()
    g.setAttribute('aBlade', new THREE.InstancedBufferAttribute(blades, 4))
    g.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 1))
    g.instanceCount = n
    return g
  }, [mask, count])
  useEffect(() => () => geometry.dispose(), [geometry])

  const material = useMemo(() => {
    light.flipY = false
    light.colorSpace = THREE.SRGBColorSpace
    light.needsUpdate = true
    return new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uPlayer: { value: new THREE.Vector2(0, 0) },
        uLight: { value: light },
        uExtent: { value: EXTENT },
        uScale: { value: LM_SCALE },
        ...THREE.UniformsLib.fog
      },
      fog: true,
      side: THREE.DoubleSide
    })
  }, [light])
  useEffect(() => () => material.dispose(), [material])

  useFrame((frame) => {
    material.uniforms.uTime.value = frame.clock.elapsedTime
    material.uniforms.uPlayer.value.set(live.pos.x, live.pos.z)
  })

  return <mesh geometry={geometry} material={material} frustumCulled={false} />
}
