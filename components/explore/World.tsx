'use client'

import { useGLTF, useTexture } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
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
  | { type: 'cyl'; pos: number[]; radius: number; halfHeight: number }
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
      rock: new THREE.MeshBasicMaterial({ vertexColors: true })
    }
  }, [tex])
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
                collisionGroups={GROUPS.world}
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
