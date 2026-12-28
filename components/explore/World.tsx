'use client'

import { Sparkles, useGLTF, useTexture } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import {
  CuboidCollider,
  CylinderCollider,
  RigidBody,
  TrimeshCollider,
  interactionGroups
} from '@react-three/rapier'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import colliders from './colliders.json'
import { input } from './input'
import { live } from './store'
import { createFallsMaterial, createWaterMaterial, fallsOrigin } from './water'

export const WORLD_URL = '/models/world/world.glb'
const TEX = {
  ground: '/models/world/ground.webp',
  light: '/models/world/ground-light.webp',
  props: '/models/world/props.webp'
}
// Must match LM_SCALE in scripts/world/build_world.py; basic materials divide lightmaps by π
const LM_SCALE = 4
const NEON_BOOST = 1.45

// Collision groups: the island and props stop everything, the invisible edge wall only stops the
// player (so cubes can still be shoved off the edge)
export const GROUPS = {
  world: interactionGroups(0, [2, 3]),
  wall: interactionGroups(1, [2]),
  player: interactionGroups(2, [0, 1, 3]),
  cube: interactionGroups(3, [0, 2, 3])
}
/** Ray queries for the camera: only solid scenery (not the edge wall or cubes) */
export const SCENERY_ONLY = interactionGroups(2, [0])

type Shape =
  | { type: 'box'; pos: number[]; half: number[]; rot: number[] }
  | { type: 'cyl'; pos: number[]; radius: number; halfHeight: number; player?: boolean }
  | { type: 'trimesh'; vertices: number[][]; indices: number[][] }

const WALL_INSET = 0.55

function walls() {
  const pts = colliders.outline.map(([x, z]) => {
    const r = Math.hypot(x, z)
    const k = (r - WALL_INSET) / r
    return [x * k, z * k]
  })
  return pts.map(([x0, z0], i) => {
    const [x1, z1] = pts[(i + 1) % pts.length]
    const dx = x1 - x0
    const dz = z1 - z0
    return {
      pos: [(x0 + x1) / 2, 1.5, (z0 + z1) / 2] as [number, number, number],
      half: [Math.hypot(dx, dz) / 2 + 0.08, 1.5, 0.15] as [number, number, number],
      yaw: Math.atan2(-dz, dx)
    }
  })
}

/** Click (not drag) on the ground: walk there. */
export function onGroundClick(e: ThreeEvent<MouseEvent>) {
  if (e.delta > 6) return
  e.stopPropagation()
  const p = e.point
  input.target = { pos: [p.x, 0, p.z], run: false }
}

type V3 = [number, number, number]

/** Leaves bend in a gentle wind, more towards the top of each tree. */
/** Point the scenery keeps clear of the camera's view (the avatar's chest), shared by the faded materials */
const sightFocus = { value: new THREE.Vector3() }

const SIGHT_FADE = /* glsl */ `
// Dissolve (dithered) near the camera and anywhere along the sight line to the avatar
vec3 sightDir = uFocus - cameraPosition;
float sightLen = length(sightDir);
float along = clamp(dot(vSceneWorld - cameraPosition, sightDir) / max(sightLen * sightLen, 1e-4), 0.0, 1.0);
float offLine = distance(vSceneWorld, cameraPosition + sightDir * along);
float keep = smoothstep(1.2, 2.6, distance(vSceneWorld, cameraPosition));
if (along < 0.95) keep = min(keep, smoothstep(0.7, 1.6, offLine));
if (keep < fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453)) discard;`

/** Flat-shaded scenery (trees, rocks); leaves can sway in a gentle wind, more towards the top of each tree. */
function natureMaterial(nodeScale: THREE.Vector3, sway: boolean) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
  const uTime = { value: 0 }
  // meshopt-quantized geometry is scaled by its node, so world offsets are converted back
  const uInvScale = { value: new THREE.Vector3(1 / nodeScale.x, 1 / nodeScale.y, 1 / nodeScale.z) }
  m.userData.uTime = uTime
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime
    shader.uniforms.uInvScale = uInvScale
    shader.uniforms.uFocus = sightFocus
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform vec3 uInvScale;\nvarying vec3 vSceneWorld;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
${
  sway
    ? `vec3 swayW = (modelMatrix * vec4(transformed, 1.0)).xyz;
float swayH = max(0.0, swayW.y - 0.6);
float swayA = sin(uTime * 1.2 + swayW.x * 0.3 + swayW.z * 0.22) * 0.6 + sin(uTime * 2.3 + swayW.x * 0.9 + swayW.z * 0.7) * 0.25;
transformed += vec3(swayA * 0.03 * swayH, 0.0, swayA * 0.018 * swayH) * uInvScale;`
    : ''
}
vSceneWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSceneWorld;\nuniform vec3 uFocus;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${SIGHT_FADE}`)
  }
  m.customProgramCacheKey = () => (sway ? 'explore-foliage' : 'explore-nature')
  return m
}

// meshopt quantizes vertex positions and moves the dequantizing scale/offset onto the node
const place = (n: THREE.Mesh) => ({ geometry: n.geometry, position: n.position, quaternion: n.quaternion, scale: n.scale })

export function World() {
  const { nodes } = useGLTF(WORLD_URL, false, true) as unknown as { nodes: Record<string, THREE.Mesh> }
  const tex = useTexture(TEX)

  const materials = useMemo(() => {
    Object.values(tex).forEach((t) => {
      // glTF UV convention (the textures were baked against the exported UVs)
      t.flipY = false
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = 8
      t.needsUpdate = true
    })
    return {
      ground: new THREE.MeshBasicMaterial({ map: tex.ground, lightMap: tex.light, lightMapIntensity: LM_SCALE * Math.PI }),
      props: new THREE.MeshBasicMaterial({ map: tex.props }),
      neon: new THREE.MeshBasicMaterial({
        vertexColors: true,
        color: new THREE.Color(NEON_BOOST, NEON_BOOST, NEON_BOOST),
        side: THREE.DoubleSide
      }),
      rock: new THREE.MeshBasicMaterial({ vertexColors: true }),
      // Trees, rocks and flowers take the scene's dusk lighting, faceted like the rest of the island
      nature: natureMaterial(nodes.nature.scale, false),
      foliage: natureMaterial(nodes.foliage.scale, true),
      water: createWaterMaterial(),
      falls: createFallsMaterial()
    }
  }, [tex, nodes.foliage.scale, nodes.nature.scale])
  useFrame((frame) => {
    const t = frame.clock.elapsedTime
    materials.water.uniforms.uTime.value = t
    materials.falls.uniforms.uTime.value = t
    const sway = materials.foliage.userData.uTime as { value: number } | undefined
    if (sway) sway.value = t
    sightFocus.value.set(live.pos.x, live.pos.y + 1.2, live.pos.z)
  })
  const falls = useMemo(() => {
    const { dir, origin } = fallsOrigin()
    return { top: [origin.x + dir.x * 0.6, 0.3, origin.y + dir.y * 0.6] as V3, base: [origin.x + dir.x * 2.6, -13, origin.y + dir.y * 2.6] as V3 }
  }, [])
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials])

  const shapes = colliders.shapes as Shape[]
  const wallBoxes = useMemo(walls, [])

  return (
    <>
      <group>
        <mesh {...place(nodes.ground)} material={materials.ground} onClick={onGroundClick} />
        <mesh {...place(nodes.props)} material={materials.props} />
        <mesh {...place(nodes.neon)} material={materials.neon} />
        <mesh {...place(nodes.rock)} material={materials.rock} />
        <mesh {...place(nodes.nature)} material={materials.nature} />
        <mesh {...place(nodes.foliage)} material={materials.foliage} />
        <mesh {...place(nodes.water)} material={materials.water} onClick={onGroundClick} />
        <mesh {...place(nodes.falls)} material={materials.falls} renderOrder={5} />
        <Sparkles count={40} scale={[3, 3, 3]} position={falls.base} size={6} speed={0.6} opacity={0.35} color="#bfe9ff" />
        <Sparkles count={14} scale={[1.6, 0.6, 1.6]} position={falls.top} size={3} speed={0.8} opacity={0.4} color="#e0f2fe" />
      </group>
      <RigidBody type="fixed" colliders={false}>
        {shapes.map((s, i) => {
          if (s.type === 'box')
            return (
              <CuboidCollider
                key={i}
                args={s.half as [number, number, number]}
                position={s.pos as [number, number, number]}
                rotation={new THREE.Euler(s.rot[0], s.rot[1], 0, 'YXZ').toArray().slice(0, 3) as [number, number, number]}
                collisionGroups={GROUPS.world}
              />
            )
          if (s.type === 'cyl')
            return (
              <CylinderCollider
                key={i}
                args={[s.halfHeight, s.radius]}
                position={s.pos as [number, number, number]}
                collisionGroups={s.player ? GROUPS.wall : GROUPS.world}
              />
            )
          return (
            <TrimeshCollider
              key={i}
              args={[new Float32Array(s.vertices.flat()), new Uint32Array(s.indices.flat())]}
              collisionGroups={GROUPS.world}
            />
          )
        })}
        {wallBoxes.map((w, i) => (
          <CuboidCollider key={`w${i}`} args={w.half} position={w.pos} rotation={[0, w.yaw, 0]} collisionGroups={GROUPS.wall} />
        ))}
      </RigidBody>
    </>
  )
}

useGLTF.preload(WORLD_URL, false, true)
