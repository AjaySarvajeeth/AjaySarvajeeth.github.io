import * as THREE from 'three'
import { ACCENT } from './textures'

export type HoloUniforms = {
  /** World-space Y; fragments above it are hidden (drives materialize + dissolve) */
  uReveal: { value: number }
  /** Height of the glowing scan band under the reveal edge */
  uEdge: { value: number }
  uEdgeColor: { value: THREE.Color }
  /** Fresnel rim strength */
  uRim: { value: number }
  uRimColor: { value: THREE.Color }
  uTime: { value: number }
}

/**
 * Patches every material of a model with a hologram effect (scan-line reveal + rim light).
 * Idempotent: the uniforms live on the root so remounts reuse the already-compiled shaders.
 */
export function createHoloUniforms(): HoloUniforms {
  return {
    uReveal: { value: 99 },
    uEdge: { value: 0.12 },
    uEdgeColor: { value: new THREE.Color(ACCENT.cyan) },
    uRim: { value: 0.5 },
    uRimColor: { value: new THREE.Color(ACCENT.cyanSoft) },
    uTime: { value: 0 }
  }
}

export function applyHologram(root: THREE.Object3D): HoloUniforms {
  const existing = root.userData.holo as HoloUniforms | undefined
  if (existing) return existing

  const uniforms = createHoloUniforms()
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    materials.forEach((m) => patchMaterial(m, uniforms))
  })
  root.userData.holo = uniforms
  return uniforms
}

export function patchMaterial(material: THREE.Material, u: HoloUniforms) {
  if (material.userData.holo) return
  material.userData.holo = true
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHoloWorld;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvHoloWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uReveal;
uniform float uEdge;
uniform vec3 uEdgeColor;
uniform float uRim;
uniform vec3 uRimColor;
uniform float uTime;
varying vec3 vHoloWorld;`
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
float holoDist = uReveal - vHoloWorld.y;
if (holoDist < 0.0) discard;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
float holoBand = 1.0 - smoothstep(0.0, uEdge, holoDist);
float holoScan = 0.55 + 0.45 * step(0.5, fract(vHoloWorld.y * 80.0 - uTime * 2.5));
float holoFresnel = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 3.0);
vec3 holoGlow = uEdgeColor * holoBand * holoScan * 5.0 + uRimColor * holoFresnel * uRim;
totalEmissiveRadiance += holoGlow;`
      )
      // Soft-cap the lit surface (not the hologram glow) below the bloom threshold, so bright
      // clothing like a white shirt reads as fabric instead of blooming into a light source
      .replace(
        '#include <opaque_fragment>',
        `vec3 holoLit = max(outgoingLight - holoGlow, vec3(0.0));
float holoPeak = max(max(holoLit.r, holoLit.g), holoLit.b);
if (holoPeak > 0.55) holoLit *= (0.55 + 0.17 * (1.0 - exp(-(holoPeak - 0.55) / 0.17))) / holoPeak;
outgoingLight = holoLit + holoGlow;
#include <opaque_fragment>`
      )
  }
  material.customProgramCacheKey = () => 'holo-avatar-v2'
  material.needsUpdate = true
}
