'use client'

import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { isBootDone } from '@/components/boot/store'
import { profile } from '@/data/profile'
import { sceneState } from './sceneState'
import { world } from './world'
import { ACCENT, getGlowTexture, makeReticleTexture, makeTextRingTexture } from './textures'

const ease = (t: number) => 1 - Math.pow(1 - THREE.MathUtils.clamp(t, 0, 1), 3)
const pulseAge = () => (performance.now() - sceneState.pulseAt) / 1000

/* ---------------------------------- grid floor ---------------------------------- */

const floorVertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const floorFragment = /* glsl */ `
uniform vec3 uColor;
uniform vec2 uCenter;
uniform float uPulseAge;
uniform float uScroll;
uniform float uPower;
uniform float uVis;
varying vec3 vWorld;

float grid(vec2 p, float cell) {
  vec2 q = p / cell;
  // fwidth can be 0 at grazing angles: guard it so no NaN reaches the HDR bloom buffer
  vec2 g = abs(fract(q - 0.5) - 0.5) / max(fwidth(q), vec2(1e-4));
  return 1.0 - min(min(g.x, g.y), 1.0);
}

void main() {
  vec2 p = vWorld.xz - uCenter;
  float r = length(p);
  // the grid slides toward the camera while the hero scrolls away ("warp")
  vec2 gp = p + vec2(0.0, uScroll * 3.0);
  float lines = grid(gp, 0.5) * 0.45 + grid(gp, 2.0) * 0.55;
  float horizon = 1.0 - smoothstep(1.0, 7.5, r);
  // powers on outward from the center
  float power = 1.0 - smoothstep(uPower * 8.0 - 0.8, uPower * 8.0, r);
  float ring = exp(-pow((r - uPulseAge * 3.2) * 5.0, 2.0)) * (1.0 - smoothstep(0.0, 2.4, uPulseAge));
  float core = exp(-r * r * 1.6) * 0.35;
  float a = (lines * 0.3 + ring * 0.9 + core) * horizon * power * uVis;
  gl_FragColor = vec4(uColor * (1.0 + ring * 1.5), a);
  #include <colorspace_fragment>
}`

function GridFloor({ animate }: { animate: boolean }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: floorVertex,
        fragmentShader: floorFragment,
        uniforms: {
          uColor: { value: new THREE.Color(ACCENT.cyan) },
          uPulseAge: { value: 99 },
          uScroll: { value: 0 },
          uPower: { value: animate ? 0 : 1 },
          uVis: { value: 1 },
          uCenter: { value: new THREE.Vector2() }
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      }),
    [animate]
  )
  useEffect(() => () => material.dispose(), [material])

  useFrame((_, delta) => {
    const u = material.uniforms
    const vis = world.params.stage
    u.uVis.value = vis
    // The grid is drawn in world space, so recenter it on whichever station the platform is at
    u.uCenter.value.set(world.avatarAt.x, world.avatarAt.z)
    if (!animate) return
    if (isBootDone()) u.uPower.value = Math.min(1, u.uPower.value + Math.min(delta, 0.05) * 0.8)
    u.uPulseAge.value = pulseAge()
    // the grid slides toward the camera as the platform powers down
    u.uScroll.value = 1 - vis
  })

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} material={material}>
      <planeGeometry args={[18, 18]} />
    </mesh>
  )
}

/* ------------------------------------ HUD rings ----------------------------------- */

function HudRings({ animate }: { animate: boolean }) {
  const glow = useMemo(getGlowTexture, [])
  const reticle = useMemo(makeReticleTexture, [])
  const text = useMemo(() => makeTextRingTexture(`${profile.name} • ${profile.role}`), [])
  useEffect(
    () => () => {
      reticle.dispose()
      text.dispose()
    },
    [reticle, text]
  )
  const outer = useRef<THREE.Mesh>(null)
  const inner = useRef<THREE.Mesh>(null)
  const group = useRef<THREE.Group>(null)
  const power = useRef(animate ? 0 : 1)
  const fades = useRef<Array<{ material: THREE.MeshBasicMaterial; base: number }>>([])

  useEffect(() => {
    const list: Array<{ material: THREE.MeshBasicMaterial; base: number }> = []
    group.current?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined
      if (!m) return
      m.transparent = true
      list.push({ material: m, base: m.opacity })
    })
    fades.current = list
  }, [])

  useFrame((_, delta) => {
    const vis = world.params.stage
    const g = group.current
    if (!g) return
    g.visible = vis > 0.01
    fades.current.forEach((f) => (f.material.opacity = f.base * vis))
    if (!animate) return
    const dt = Math.min(delta, 0.05)
    if (isBootDone()) power.current = Math.min(1, power.current + dt * 0.9)
    const s = (0.55 + 0.45 * ease(power.current)) * (0.7 + 0.3 * vis)
    g.scale.set(s, s, s)
    if (outer.current) outer.current.rotation.z += dt * 0.12
    if (inner.current) inner.current.rotation.z -= dt * 0.2
  })

  return (
    <group ref={group} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
      <mesh renderOrder={1}>
        <circleGeometry args={[0.66, 64]} />
        <meshBasicMaterial color="#050a14" transparent opacity={0.75} depthWrite={false} />
      </mesh>
      {/* soft blob shadow under the feet */}
      <mesh renderOrder={2} position={[0, 0, 0.001]}>
        <planeGeometry args={[1.3, 1.3]} />
        <meshBasicMaterial map={glow} color="#000000" transparent opacity={0.85} depthWrite={false} />
      </mesh>
      <mesh renderOrder={3} position={[0, 0, 0.002]}>
        <ringGeometry args={[0.64, 0.66, 96]} />
        <meshBasicMaterial color={ACCENT.cyan} toneMapped={false} />
      </mesh>
      <mesh ref={inner} renderOrder={4} position={[0, 0, 0.003]}>
        <planeGeometry args={[2.3, 2.3]} />
        <meshBasicMaterial
          map={text}
          color={ACCENT.violet}
          transparent
          opacity={0.7}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <mesh ref={outer} renderOrder={5} position={[0, 0, 0.004]}>
        <planeGeometry args={[3.1, 3.1]} />
        <meshBasicMaterial
          map={reticle}
          color={ACCENT.cyan}
          transparent
          opacity={0.6}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  )
}

/* ----------------------------------- light beam ----------------------------------- */

const BEAM_HEIGHT = 3.6

const beamVertex = /* glsl */ `
uniform float uHeight;
varying vec3 vN;
varying vec3 vV;
varying float vH;
void main() {
  vH = position.y / uHeight + 0.5;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = normalize(-mv.xyz);
  vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}`

const beamFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
uniform float uTime;
varying vec3 vN;
varying vec3 vV;
varying float vH;
void main() {
  float edge = pow(1.0 - abs(dot(vN, vV)), 1.5) * 0.85 + 0.1;
  float fade = pow(max(1.0 - vH, 0.0), 1.6);
  float streaks = 0.7 + 0.3 * sin(vH * 42.0 - uTime * 5.0);
  gl_FragColor = vec4(uColor, edge * fade * streaks * uIntensity);
  #include <colorspace_fragment>
}`

/** Beam intensity: bright while the avatar (de)materializes, flashes on pulses, idles low. */
function beamLevel() {
  const pulse = Math.max(0, 1 - pulseAge() / 1.4)
  const transit = sceneState.edgeActive ? 1 : 0
  return Math.max(0.14, transit * 0.95, pulse * 0.7)
}

function LightBeam({ animate }: { animate: boolean }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: beamVertex,
        fragmentShader: beamFragment,
        uniforms: {
          uColor: { value: new THREE.Color(ACCENT.cyan) },
          uIntensity: { value: animate ? 0 : 0.14 },
          uTime: { value: 0 },
          uHeight: { value: BEAM_HEIGHT }
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending
      }),
    [animate]
  )
  useEffect(() => () => material.dispose(), [material])
  const light = useRef<THREE.PointLight>(null)

  useFrame((state, delta) => {
    const u = material.uniforms
    const vis = world.params.stage
    if (!animate) {
      u.uIntensity.value = 0.14 * vis
      if (light.current) light.current.intensity = 2 * vis
      return
    }
    u.uTime.value = state.clock.elapsedTime
    u.uIntensity.value = THREE.MathUtils.damp(u.uIntensity.value, beamLevel() * vis, 6, Math.min(delta, 0.05))
    if (light.current) light.current.intensity = (1 + u.uIntensity.value * 10) * vis
  })

  return (
    <group>
      <mesh position={[0, BEAM_HEIGHT / 2, 0]} material={material} renderOrder={10}>
        <cylinderGeometry args={[0.72, 0.58, BEAM_HEIGHT, 48, 1, true]} />
      </mesh>
      {/* cyan uplight on the avatar from the platform */}
      <pointLight ref={light} position={[0, 0.25, 0.7]} color={ACCENT.cyan} intensity={2} distance={3} />
    </group>
  )
}

/* ---------------------------------- rising motes ---------------------------------- */

const MOTES = 160

function Motes({ animate, lite }: { animate: boolean; lite: boolean }) {
  const glow = useMemo(getGlowTexture, [])
  const data = useMemo(
    () => ({
      pos: new Float32Array(MOTES * 3),
      vel: new Float32Array(MOTES * 3),
      life: new Float32Array(MOTES),
      budget: 0
    }),
    []
  )
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(data.pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3))
    return g
  }, [data])
  useEffect(() => () => geometry.dispose(), [geometry])
  const tint = useMemo(() => new THREE.Color(ACCENT.cyanSoft), [])

  useFrame((_, delta) => {
    if (!animate) return
    const dt = Math.min(delta, 0.05)
    const transit = sceneState.edgeActive
    // Burst along the scan line while the avatar (de)materializes; a gentle trickle otherwise
    data.budget += dt * (transit ? 150 : 7) * world.params.stage * (lite ? 0.4 : 1)
    for (let i = 0; i < MOTES && data.budget >= 1; i++) {
      if (data.life[i] > 0) continue
      data.budget -= 1
      const a = Math.random() * Math.PI * 2
      const r = (transit ? 0.34 : 0.6) * Math.sqrt(Math.random())
      data.pos[i * 3] = Math.cos(a) * r
      data.pos[i * 3 + 1] = transit ? sceneState.edgeY : 0.05
      data.pos[i * 3 + 2] = Math.sin(a) * r
      data.vel[i * 3] = (Math.random() - 0.5) * 0.25
      data.vel[i * 3 + 1] = 0.25 + Math.random() * 0.55
      data.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.25
      data.life[i] = 1
    }
    data.budget = Math.min(data.budget, 4)

    const col = geometry.getAttribute('color') as THREE.BufferAttribute
    for (let i = 0; i < MOTES; i++) {
      if (data.life[i] <= 0) {
        col.setXYZ(i, 0, 0, 0)
        continue
      }
      data.life[i] -= dt * 0.7
      data.pos[i * 3] += data.vel[i * 3] * dt
      data.pos[i * 3 + 1] += data.vel[i * 3 + 1] * dt
      data.pos[i * 3 + 2] += data.vel[i * 3 + 2] * dt
      const l = Math.max(0, data.life[i])
      col.setXYZ(i, tint.r * l, tint.g * l, tint.b * l)
    }
    col.needsUpdate = true
    ;(geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
  })

  if (!animate) return null
  return (
    <points geometry={geometry} frustumCulled={false}>
      <pointsMaterial
        map={glow}
        size={0.07}
        vertexColors
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  )
}

/** Futuristic platform: grid floor, rotating HUD rings, teleport beam and rising motes. */
export function Stage({ animate, lite }: { animate: boolean; lite: boolean }) {
  return (
    <>
      <GridFloor animate={animate} />
      <HudRings animate={animate} />
      <LightBeam animate={animate} />
      <Motes animate={animate} lite={lite} />
    </>
  )
}
