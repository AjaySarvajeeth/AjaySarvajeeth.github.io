import * as THREE from 'three'
import colliders from './colliders.json'
import layout from './layout.json'

const TAU = Math.PI * 2

/** Where the stream leaves the island (same construction as scripts/world/build_world.py). */
export function fallsOrigin() {
  const [px, , pz] = layout.pond.pos
  const a = Math.atan2(pz, px)
  const pts = colliders.outline
  const f = ((((a % TAU) + TAU) % TAU) / TAU) * pts.length
  const i = Math.floor(f) % pts.length
  const j = (i + 1) % pts.length
  const r0 = Math.hypot(pts[i][0], pts[i][1])
  const r1 = Math.hypot(pts[j][0], pts[j][1])
  const r = r0 + (r1 - r0) * (f - Math.floor(f))
  return { dir: new THREE.Vector2(Math.cos(a), Math.sin(a)), origin: new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r) }
}

const worldVertex = /* glsl */ `
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`

/** Pond and stream: dark water reflecting the dusk sky, rippling, with flow streaks in the stream. */
export function createWaterMaterial() {
  const { dir } = fallsOrigin()
  const [px, , pz] = layout.pond.pos
  return new THREE.ShaderMaterial({
    vertexShader: worldVertex,
    fragmentShader: /* glsl */ `
uniform float uTime;
uniform vec2 uDir;
uniform float uStart;
varying vec3 vWorld;
#include <fog_pars_fragment>
void main() {
  vec2 p = vWorld.xz;
  float along = dot(p, uDir);
  float flow = smoothstep(uStart, uStart + 1.2, along);
  vec2 q = p - uDir * uTime * 0.9 * flow;
  float dx = cos(q.x * 2.3 + uTime * 0.8) * 0.5 + cos((q.x + q.y) * 4.1 - uTime * 1.3) * 0.25;
  float dz = sin(q.y * 2.7 - uTime * 0.7) * 0.5 + sin((q.x - q.y) * 3.6 + uTime * 1.1) * 0.25;
  vec3 n = normalize(vec3(dx * 0.12, 1.0, dz * 0.12));
  vec3 v = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 deep = vec3(0.004, 0.018, 0.03);
  vec3 sky = vec3(0.07, 0.045, 0.14);
  vec3 col = mix(deep, sky, 0.2 + 0.7 * fres);
  // Moon glints
  vec3 h = normalize(normalize(vec3(-0.4, 0.8, 0.3)) + v);
  col += vec3(0.6, 0.7, 0.95) * pow(max(dot(n, h), 0.0), 180.0) * 1.4;
  // Streaks where the water runs to the edge
  float across = dot(p, vec2(-uDir.y, uDir.x));
  float streak = smoothstep(0.86, 1.0, sin(along * 5.0 - uTime * 5.0 + sin(across * 4.0) * 1.5) * 0.5 + 0.5);
  col += vec3(0.25, 0.35, 0.4) * streak * flow * 0.5;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
    uniforms: {
      uTime: { value: 0 },
      uDir: { value: dir },
      uStart: { value: Math.hypot(px, pz) + layout.pond.radius * 0.8 },
      ...THREE.UniformsLib.fog
    },
    fog: true
  })
}

/** Waterfall: falling white-teal streaks that thin into mist. */
export function createFallsMaterial() {
  const { dir, origin } = fallsOrigin()
  return new THREE.ShaderMaterial({
    vertexShader: worldVertex,
    fragmentShader: /* glsl */ `
uniform float uTime;
uniform vec2 uDir;
uniform vec2 uOrigin;
varying vec3 vWorld;
#include <fog_pars_fragment>
float hash(float x) { return fract(sin(x * 91.3) * 43758.5); }
void main() {
  float y = -vWorld.y;
  float t = clamp(pow(max(y, 0.0) / 16.0, 1.0 / 1.3), 0.0, 1.0);
  float lat = dot(vWorld.xz - uOrigin, vec2(-uDir.y, uDir.x)) / (0.62 + 0.9 * t);
  float col = floor((lat + 1.0) * 14.0);
  float speed = 1.4 + hash(col) * 0.8;
  float s = fract(y * 0.35 - uTime * speed + hash(col + 3.0));
  float streak = smoothstep(0.0, 0.25, s) * smoothstep(1.0, 0.55, s);
  float sides = smoothstep(1.0, 0.55, abs(lat));
  float a = (0.35 + 0.55 * streak) * sides * smoothstep(1.0, 0.45, t);
  vec3 c = mix(vec3(0.25, 0.42, 0.5), vec3(0.75, 0.9, 1.0), streak) * (0.55 + 0.45 * (1.0 - t));
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
    uniforms: { uTime: { value: 0 }, uDir: { value: dir }, uOrigin: { value: origin }, ...THREE.UniformsLib.fog },
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  })
}
