'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'

// A single NaN/Inf pixel would be smeared into black blocks by the bloom blur: zero them out first
const SanitizeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  bvec4 bad = bvec4(isnan(c.r) || isinf(c.r), isnan(c.g) || isinf(c.g), isnan(c.b) || isinf(c.b), isnan(c.a) || isinf(c.a));
  gl_FragColor = any(bad) ? vec4(0.0) : clamp(c, 0.0, 64.0);
}`
}

/**
 * Soft glow on the brightest parts of the scene (hologram edges, HUD rings, nodes) using three's
 * own post-processing passes. Takes over rendering: R3F skips its render when a frame callback
 * has a positive priority.
 */
export function Bloom({ strength = 0.65, radius = 0.5, threshold = 0.9 }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const dpr = useThree((s) => s.viewport.dpr)

  const composer = useMemo(() => {
    // HDR target lets highlights exceed 1.0 before the glow. MSAA only on standard-density screens:
    // high-DPR pixels are small enough, and 4x samples there would cost hundreds of MB.
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: dpr > 1.25 ? 0 : 4 })
    const c = new EffectComposer(gl, target)
    c.addPass(new RenderPass(scene, camera))
    c.addPass(new ShaderPass(SanitizeShader))
    c.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), strength, radius, threshold))
    // Tone mapping + sRGB conversion happen here instead of on the scene render
    c.addPass(new OutputPass())
    return c
  }, [gl, scene, camera, strength, radius, threshold, dpr])

  useEffect(() => {
    composer.setPixelRatio(dpr)
    composer.setSize(size.width, size.height)
  }, [composer, size.width, size.height, dpr])

  useEffect(
    () => () => {
      composer.passes.forEach((pass) => pass.dispose())
      composer.dispose()
    },
    [composer]
  )

  useFrame((_, delta) => {
    composer.render(delta)
  }, 1)

  return null
}
