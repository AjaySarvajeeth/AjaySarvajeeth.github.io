import * as THREE from 'three'
import { getGlowTexture } from './textures'

const vertexShader = /* glsl */ `
attribute float aSize;
uniform float uScale;
uniform float uNear;
uniform float uFar;
varying vec3 vColor;
varying float vFade;
void main() {
  vColor = color;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = max(-mv.z, 0.001);
  gl_PointSize = min(aSize * uScale / d, 80.0);
  // fade points that get very close (fly-through) or very far
  vFade = smoothstep(uNear, uNear * 3.0, d) * (1.0 - smoothstep(uFar * 0.55, uFar, d));
  gl_Position = projectionMatrix * mv;
}`

const fragmentShader = /* glsl */ `
uniform sampler2D uMap;
uniform float uOpacity;
varying vec3 vColor;
varying float vFade;
void main() {
  float a = texture2D(uMap, gl_PointCoord).a * uOpacity * vFade;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor, a);
}`

/**
 * Additive glowing points with per-point size (`aSize`) and color, clamped on-screen size and
 * near/far fades. Update `uScale` with the drawing-buffer height / 2 (see `syncPointScale`).
 */
export function createGlowPointsMaterial({ opacity = 1, near = 0.5, far = 45 } = {}) {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uMap: { value: getGlowTexture() },
      uOpacity: { value: opacity },
      uScale: { value: 400 },
      uNear: { value: near },
      uFar: { value: far }
    },
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  })
}

export function syncPointScale(material: THREE.ShaderMaterial, gl: THREE.WebGLRenderer) {
  material.uniforms.uScale.value = gl.domElement.height * 0.5
}

/** Deterministic PRNG so generated layouts look the same on every visit. */
export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
