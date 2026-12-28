'use client'

import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { isBootDone } from '@/components/boot/store'
import { sound } from '@/components/sound/engine'
import type { AvatarConfig } from '@/data/avatar'
import { findMorph, setMorph } from './expression'
import { applyHologram } from './holo'
import { isUiTarget, scenePointer } from './pointer'
import { sceneState } from './sceneState'
import { world } from './world'

const HEAD_RE = /head(_?\d+)?$/i
const NECK_RE = /neck(_?\d+)?$/i
const INTRO_SECONDS = 1.8
/** Idle time after the last scroll before a half-finished materialize/dissolve completes */
const SETTLE_MS = 350
/** Ground speed (units/s) each in-place clip looks right at, at its natural playback rate */
const WALK_SPEED = 1.45
const RUN_SPEED = 3.9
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
    const walk = findClip(animations, config.clips.walk, /walk/i)
    const run = findClip(animations, config.clips.run, /run/i)
    return {
      idle: idle ? mixer.clipAction(idle) : null,
      wave: wave ? mixer.clipAction(wave) : null,
      walk: walk ? mixer.clipAction(walk) : null,
      run: run ? mixer.clipAction(run) : null
    }
  }, [animations, mixer, config.clips.idle, config.clips.wave, config.clips.walk, config.clips.run])

  const look = useMemo(() => {
    const neck = findBone(scene, config.bones?.neck, NECK_RE)
    const head = findBone(scene, config.bones?.head, HEAD_RE)
    return { neck: neck ? new LookBone(neck) : null, head: head ? new LookBone(head) : null }
  }, [scene, config.bones?.neck, config.bones?.head])
  const smile = useMemo(() => findMorph(scene, config.smile?.morph), [scene, config.smile?.morph])

  const state = useRef({ yaw: 0, pitch: 0, waving: false, waveW: 0, phase: 0, intro: 0, vis: 0, armed: true, request: sceneState.waveRequestAt })
  const holo = useMemo(() => applyHologram(scene), [scene])
  const root = useRef<THREE.Group>(null)
  const headNdc = useMemo(() => new THREE.Vector3(), [])
  const camera = useThree((s) => s.camera)

  const wave = useCallback(() => {
    const { wave: waveAction } = actions
    if (!waveAction || state.current.waving) return
    state.current.waving = true
    if (world.walker.pos.distanceTo(world.avatarAt) < 0.8) {
      sceneState.pulseAt = performance.now()
      sound.play('pulse')
    }
    waveAction.reset()
    waveAction.setLoop(THREE.LoopOnce, 1)
    waveAction.clampWhenFinished = true
    waveAction.play()
  }, [actions])

  useEffect(() => {
    const s = state.current
    scene.traverse((o) => {
      // Animated skinned meshes can be culled by their bind-pose bounds
      if ((o as THREE.Mesh).isMesh) o.frustumCulled = false
    })
    // Locomotion clips play continuously; their weights are blended from the walker's speed each frame
    for (const action of [actions.idle, actions.walk, actions.run]) action?.reset().play()
    actions.walk?.setEffectiveTimeScale(0)
    actions.run?.setEffectiveTimeScale(0)
    s.intro = animate ? 0 : 1
    s.vis = world.params.avatar
    if (animate && s.vis > 0.5) sceneState.pulseAt = performance.now()

    const onFinished = (e: { action: THREE.AnimationAction }) => {
      if (e.action === actions.wave) s.waving = false
    }
    mixer.addEventListener('finished', onFinished)

    return () => {
      mixer.removeEventListener('finished', onFinished)
      mixer.stopAllAction()
      s.waving = false
      sceneState.edgeActive = false
    }
  }, [scene, mixer, actions, animate])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const s = state.current
    const h = config.height
    look.neck?.restore()
    look.head?.restore()

    // idle → walk → run by ground speed; walk and run share one gait phase so blends don't stutter
    const speed = animate ? world.walker.speed : 0
    const idleW = 1 - THREE.MathUtils.smoothstep(speed, 0.12, 0.6)
    const runW = THREE.MathUtils.smoothstep(speed, 2.1, 3.3)
    const walkW = Math.max(0, 1 - idleW - runW)
    s.waveW = animate ? THREE.MathUtils.damp(s.waveW, s.waving ? 1 : 0, 8, dt) : 0
    // A relaxed smile that broadens while waving
    if (config.smile) setMorph(smile, THREE.MathUtils.lerp(config.smile.rest, config.smile.wave, s.waveW))
    const body = 1 - s.waveW
    actions.idle?.setEffectiveWeight(idleW * body)
    actions.walk?.setEffectiveWeight(walkW * body)
    actions.run?.setEffectiveWeight(runW * body)
    actions.wave?.setEffectiveWeight(s.waveW)
    if (!s.waving && s.waveW < 0.01) actions.wave?.stop()
    const { walk, run } = actions
    if (walk && run && walkW + runW > 0.001) {
      const walkRate = THREE.MathUtils.clamp(speed / WALK_SPEED, 0.55, 1.7) / walk.getClip().duration
      const runRate = THREE.MathUtils.clamp(speed / RUN_SPEED, 0.7, 1.6) / run.getClip().duration
      const before = s.phase
      s.phase = (s.phase + dt * THREE.MathUtils.lerp(walkRate, runRate, runW / (walkW + runW))) % 1
      // Two footfalls per gait cycle
      if (walkW + runW > 0.4 && (s.phase < before || (before < 0.5 && s.phase >= 0.5))) sound.play('step')
      walk.time = s.phase * walk.getClip().duration
      run.time = s.phase * run.getClip().duration
    }
    mixer.update(animate ? dt : 0)

    // Visibility follows the scroll timeline: dissolves leaving the hero, rebuilds at Contact
    // Visibility follows the scroll, but once scrolling stops mid-transition it finishes the nearer
    // way (fully in or fully out) instead of freezing half-scanned with the edge across the body
    const settled = performance.now() - world.lastScrollAt > SETTLE_MS
    const raw = world.params.avatar
    const target = settled && raw > 0.02 && raw < 0.98 ? (raw >= 0.5 ? 1 : 0) : raw
    s.vis = animate ? THREE.MathUtils.damp(s.vis, target, settled ? 3.5 : 5, dt) : target
    // The first materialize waits for the boot overlay so it isn't played behind it
    s.intro = animate ? (isBootDone() ? Math.min(1, s.intro + dt / INTRO_SECONDS) : 0) : 1
    const reveal = animate ? Math.min(easeInOut(s.intro), s.vis) : target > 0.5 ? 1 : 0
    const edge = THREE.MathUtils.lerp(-0.1, h + 0.15, reveal)
    holo.uReveal.value = world.walker.pos.y + edge
    holo.uTime.value += dt
    if (root.current) root.current.visible = reveal > 0.002
    sceneState.edgeY = edge
    // The platform only reacts (beam, motes) when the avatar (de)materializes on it
    const onPlatform = world.walker.pos.distanceTo(world.avatarAt) < 0.8
    const wasActive = sceneState.edgeActive
    sceneState.edgeActive = animate && onPlatform && edge > -0.05 && edge < h + 0.1
    if (sceneState.edgeActive && !wasActive && reveal < 0.5 && target > 0.5) sound.play('materialize')

    if (!animate || reveal < 0.002) return
    const pulse = Math.max(0, 1 - (performance.now() - sceneState.pulseAt) / 1200)
    holo.uRim.value = 0.45 + pulse * 0.9

    // Wave whenever the avatar settles on a platform facing you (page load, arriving at Contact)
    if (reveal > 0.985 && s.armed && world.walker.home) {
      s.armed = false
      wave()
    } else if (reveal < 0.2 || speed > 1) {
      s.armed = true
    }
    // Something on the page asked the avatar to greet the visitor
    if (sceneState.waveRequestAt !== s.request) {
      s.request = sceneState.waveRequestAt
      if (reveal > 0.98 && world.walker.home) wave()
    }

    // Aim from where the head actually is on screen, so layout/lens shift doesn't skew tracking
    if (root.current) root.current.localToWorld(headNdc.set(0, h * 0.92, 0)).project(camera)
    const dx = THREE.MathUtils.clamp((scenePointer.x - headNdc.x) * 0.6, -0.8, 0.8)
    const dy = THREE.MathUtils.clamp((scenePointer.y - headNdc.y) * 0.5, -0.45, 0.45)
    // Only track the cursor while standing still; walking looks straight ahead
    s.yaw = THREE.MathUtils.damp(s.yaw, dx * idleW, 4, dt)
    s.pitch = THREE.MathUtils.damp(s.pitch, -dy * idleW, 4, dt)
    if (look.neck) look.neck.apply(s.yaw * 0.4, s.pitch * 0.4)
    if (look.head) {
      const share = look.neck ? 0.6 : 1
      look.head.apply(s.yaw * share, s.pitch * share)
    }
  })

  const interactive = (e: ThreeEvent<PointerEvent | MouseEvent>) =>
    !!actions.wave && world.params.avatar > 0.5 && world.walker.speed < 0.4 && !isUiTarget(e.nativeEvent)

  return (
    <group ref={root} rotation={[0, config.rotationY ?? 0, 0]}>
      <group position={fit.position} scale={fit.scale}>
        <primitive object={scene} />
      </group>
      {/* Cheap invisible hit area instead of raycasting the skinned mesh */}
      <mesh
        visible={false}
        position={[0, config.height / 2, 0]}
        onClick={(e) => {
          if (!interactive(e)) return
          e.stopPropagation()
          wave()
        }}
        onPointerOver={(e) => {
          if (interactive(e)) document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          document.body.style.cursor = ''
        }}
      >
        <capsuleGeometry args={[config.height * 0.2, config.height * 0.6, 4, 8]} />
      </mesh>
    </group>
  )
}
