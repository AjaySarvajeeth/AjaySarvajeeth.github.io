'use client'

import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { AvatarConfig } from '@/data/avatar'
import { applyHologram } from './holo'
import { scenePointer } from './pointer'
import { sceneState } from './sceneState'

const HEAD_RE = /head(_?\d+)?$/i
const NECK_RE = /neck(_?\d+)?$/i
const INTRO_SECONDS = 1.8
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

function findBone(root: THREE.Object3D, explicit: string | undefined, pattern: RegExp) {
  let found: THREE.Object3D | null = null
  root.traverse((o) => {
    if (found || !(o as THREE.Bone).isBone) return
    if (explicit ? o.name === explicit : pattern.test(o.name)) found = o
  })
  return found as THREE.Object3D | null
}

function findClip(clips: THREE.AnimationClip[], explicit: string | undefined, pattern: RegExp) {
  return (
    (explicit && clips.find((c) => c.name === explicit)) || clips.find((c) => pattern.test(c.name)) || null
  )
}

/** Head-tracking helper: rotates a bone in world space while preserving the animated pose. */
class LookBone {
  private base = new THREE.Quaternion()
  private parentQ = new THREE.Quaternion()
  private offset = new THREE.Quaternion()
  private euler = new THREE.Euler(0, 0, 0, 'YXZ')
  private applied = false

  constructor(readonly bone: THREE.Object3D) {}

  // Undo last frame's offset so bones the clip doesn't animate don't accumulate rotation
  restore() {
    if (this.applied) this.bone.quaternion.copy(this.base)
    this.applied = false
  }

  apply(yaw: number, pitch: number) {
    const parent = this.bone.parent
    if (!parent) return
    this.base.copy(this.bone.quaternion)
    parent.updateWorldMatrix(true, false)
    parent.getWorldQuaternion(this.parentQ)
    this.offset.setFromEuler(this.euler.set(pitch, yaw, 0))
    // local' = parent^-1 * worldOffset * parent * local
    this.bone.quaternion
      .premultiply(this.parentQ)
      .premultiply(this.offset)
      .premultiply(this.parentQ.invert())
    this.applied = true
  }
}

export function Avatar({ config, animate }: { config: AvatarConfig; animate: boolean }) {
  const { scene, animations } = useGLTF(config.url, false, true)

  const fit = useMemo(() => {
    scene.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(scene)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const scale = config.height / (size.y || 1)
    return {
      scale,
      position: [-center.x * scale, -box.min.y * scale, -center.z * scale] as [number, number, number]
    }
  }, [scene, config.height])

  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene])
  const actions = useMemo(() => {
    const idle = findClip(animations, config.clips.idle, /idle/i)
    const wave = findClip(animations, config.clips.wave, /wave|greet|hello/i)
    return {
      idle: idle ? mixer.clipAction(idle) : null,
      wave: wave ? mixer.clipAction(wave) : null
    }
  }, [animations, mixer, config.clips.idle, config.clips.wave])

  const look = useMemo(() => {
    const neck = findBone(scene, config.bones?.neck, NECK_RE)
    const head = findBone(scene, config.bones?.head, HEAD_RE)
    return { neck: neck ? new LookBone(neck) : null, head: head ? new LookBone(head) : null }
  }, [scene, config.bones?.neck, config.bones?.head])

  const state = useRef({ yaw: 0, pitch: 0, waving: false, intro: 0 })
  const holo = useMemo(() => applyHologram(scene), [scene])
  const root = useRef<THREE.Group>(null)
  const headNdc = useMemo(() => new THREE.Vector3(), [])
  const camera = useThree((s) => s.camera)

  const wave = useCallback(() => {
    const { wave: waveAction, idle } = actions
    if (!waveAction || state.current.waving) return
    state.current.waving = true
    sceneState.pulseAt = performance.now()
    waveAction.reset()
    waveAction.setLoop(THREE.LoopOnce, 1)
    waveAction.clampWhenFinished = true
    waveAction.fadeIn(0.3).play()
    idle?.fadeOut(0.3)
  }, [actions])

  useEffect(() => {
    const s = state.current
    scene.traverse((o) => {
      // Animated skinned meshes can be culled by their bind-pose bounds
      if ((o as THREE.Mesh).isMesh) o.frustumCulled = false
    })
    actions.idle?.reset().play()
    s.intro = animate ? 0 : 1
    if (animate) sceneState.pulseAt = performance.now()

    const onFinished = (e: { action: THREE.AnimationAction }) => {
      if (e.action !== actions.wave) return
      actions.idle?.reset().fadeIn(0.4).play()
      actions.wave.fadeOut(0.4)
      s.waving = false
    }
    mixer.addEventListener('finished', onFinished)
    // Wave once the materialize sweep has finished
    const intro = animate ? window.setTimeout(wave, INTRO_SECONDS * 1000 + 250) : undefined

    return () => {
      window.clearTimeout(intro)
      mixer.removeEventListener('finished', onFinished)
      mixer.stopAllAction()
      s.waving = false
      sceneState.edgeActive = false
    }
  }, [scene, mixer, actions, animate, wave])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    look.neck?.restore()
    look.head?.restore()
    mixer.update(animate ? dt : 0)
    if (!animate) {
      holo.uReveal.value = 99
      return
    }

    const s = state.current
    const h = config.height
    // Materialize bottom → top on load; dissolve top → bottom as the hero scrolls away
    s.intro = Math.min(1, s.intro + dt / INTRO_SECONDS)
    const introY = THREE.MathUtils.lerp(-0.1, h + 0.15, easeInOut(s.intro))
    const outY = THREE.MathUtils.lerp(h + 0.15, -0.1, THREE.MathUtils.smoothstep(sceneState.scroll, 0.1, 0.6))
    const edge = Math.min(introY, outY)
    holo.uReveal.value = edge
    holo.uTime.value += dt
    sceneState.edgeY = edge
    sceneState.edgeActive = edge > -0.05 && edge < h + 0.1
    const pulse = Math.max(0, 1 - (performance.now() - sceneState.pulseAt) / 1200)
    holo.uRim.value = 0.45 + pulse * 0.9

    // Aim from where the head actually is on screen, so layout/lens shift doesn't skew tracking
    if (root.current) root.current.localToWorld(headNdc.set(0, h * 0.92, 0)).project(camera)
    const dx = THREE.MathUtils.clamp((scenePointer.x - headNdc.x) * 0.6, -0.8, 0.8)
    const dy = THREE.MathUtils.clamp((scenePointer.y - headNdc.y) * 0.5, -0.45, 0.45)
    s.yaw = THREE.MathUtils.damp(s.yaw, dx, 4, dt)
    s.pitch = THREE.MathUtils.damp(s.pitch, -dy, 4, dt)
    if (look.neck) look.neck.apply(s.yaw * 0.4, s.pitch * 0.4)
    if (look.head) {
      const share = look.neck ? 0.6 : 1
      look.head.apply(s.yaw * share, s.pitch * share)
    }
  })

  const setCursor = (c: string) => () => {
    if (actions.wave) document.body.style.cursor = c
  }

  return (
    <group ref={root} rotation={[0, config.rotationY ?? 0, 0]}>
      <group position={fit.position} scale={fit.scale}>
        <primitive object={scene} />
      </group>
      {/* Cheap invisible hit area instead of raycasting the skinned mesh */}
      <mesh
        visible={false}
        position={[0, config.height / 2, 0]}
        onClick={wave}
        onPointerOver={setCursor('pointer')}
        onPointerOut={setCursor('')}
      >
        <capsuleGeometry args={[config.height * 0.2, config.height * 0.6, 4, 8]} />
      </mesh>
    </group>
  )
}
