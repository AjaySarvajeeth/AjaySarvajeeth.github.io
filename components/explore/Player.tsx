'use client'

import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import {
  CapsuleCollider,
  RigidBody,
  useBeforePhysicsStep,
  useRapier,
  type RapierCollider,
  type RapierRigidBody
} from '@react-three/rapier'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { avatar } from '@/data/avatar'
import { sound } from '@/components/sound/engine'
import { findMorph, setMorph } from '@/components/three/expression'
import { createHoloUniforms, patchMaterial } from '@/components/three/holo'
import { director } from './director'
import { input, moveWish } from './input'
import { RETURN_KEY } from './keys'
import layout from './layout.json'
import { exploreStore, interactableById, interactables, live } from './store'
import { Hoverboard } from './Hoverboard'
import { onGrass } from './surface'
import { GROUPS, SCENERY_ONLY } from './World'

const HALF = 0.55
const RADIUS = 0.35
const BODY_Y = HALF + RADIUS
const WALK = 2.3
const RUN = 5.4
const BOARD = 7.5
const BOARD_BOOST = 11
const BOARD_LIFT = 0.24
const BODY_LIFT_OFFSET = 0
const GRAVITY = 24
const WALK_CLIP_SPEED = 1.45
const RUN_CLIP_SPEED = 3.9
const CAM = { minDist: 2.6, maxDist: 13, minPitch: 0.04, maxPitch: 1.25 }
// Mouse look: the cursor's position swings the view around the avatar (up to LOOK_YAW either side);
// near the left/right edges the camera keeps turning, so a mouse alone can look all the way round
const LOOK_YAW = 0.7
const LOOK_PITCH = 0.22
const EDGE = 0.78
const EDGE_TURN = 1.7

const IDENTITY = { x: 0, y: 0, z: 0, w: 1 }

const dampAngle = (a: number, b: number, lambda: number, dt: number) => {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a))
  return a + d * (1 - Math.exp(-lambda * dt))
}


function startPose() {
  try {
    // Read only: React may run this twice in development; the key is cleared after mount
    const saved = JSON.parse(sessionStorage.getItem(RETURN_KEY) ?? 'null')
    if (saved && Number.isFinite(saved.x)) {
      director.returnKiosk = Number.isInteger(saved.kiosk) ? saved.kiosk : null
      return { y: 0, ...saved } as { x: number; y: number; z: number; yaw: number; camYaw: number }
    }
  } catch {}
  director.returnKiosk = null
  return { x: layout.spawn.pos[0], y: 0, z: layout.spawn.pos[2], yaw: layout.spawn.yaw, camYaw: 0 }
}

export function saveReturnPose(kiosk?: number) {
  try {
    sessionStorage.setItem(RETURN_KEY, JSON.stringify({ x: live.pos.x, y: live.pos.y, z: live.pos.z, yaw: live.yaw, camYaw: live.camYaw, kiosk }))
  } catch {}
}

/** Your avatar, cloned so it doesn't fight the home page's hologram over the shared GLB. */
function useAvatarRig() {
  const { scene, animations } = useGLTF(avatar.url, false, true)
  return useMemo(() => {
    const root = cloneSkinned(scene)
    const plain = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
    const holo = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
    const uniforms = createHoloUniforms()
    uniforms.uRim.value = 1.8
    // A soft lavender rim on the normal avatar so the dark suit reads against the dusk ground
    const rim = createHoloUniforms()
    rim.uRim.value = 0.55
    rim.uRimColor.value.set('#cfc8ff')
    const fresh = (m: THREE.Material) => {
      const c = m.clone()
      delete c.userData.holo
      return c
    }
    root.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.frustumCulled = false
      const mats = Array.isArray(mesh.material) ? mesh.material.map(fresh) : fresh(mesh.material)
      mesh.material = mats
      plain.set(mesh, mats)
      const h = Array.isArray(mats) ? mats.map((m) => m.clone()) : mats.clone()
      ;(Array.isArray(h) ? h : [h]).forEach((m) => {
        // Translucent cyan hologram: the reward for finding every data shard
        m.transparent = true
        m.opacity = 0.78
        const std = m as THREE.MeshStandardMaterial
        if (std.emissive) {
          std.emissive.set('#22d3ee')
          std.emissiveIntensity = 0.22
        }
        patchMaterial(m, uniforms)
      })
      ;(Array.isArray(mats) ? mats : [mats]).forEach((m) => patchMaterial(m, rim))
      holo.set(mesh, h)
    })
    root.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(root)
    const size = box.getSize(new THREE.Vector3())
    const scale = avatar.height / (size.y || 1)
    const mixer = new THREE.AnimationMixer(root)
    const clip = (name: string | undefined, re: RegExp) =>
      (name && animations.find((c) => c.name === name)) || animations.find((c) => re.test(c.name)) || null
    const act = (c: THREE.AnimationClip | null) => (c ? mixer.clipAction(c) : null)
    return {
      root,
      scale,
      offset: new THREE.Vector3(-((box.min.x + box.max.x) / 2) * scale, -box.min.y * scale, -((box.min.z + box.max.z) / 2) * scale),
      mixer,
      idle: act(clip(avatar.clips.idle, /idle/i)),
      walk: act(clip(avatar.clips.walk, /walk/i)),
      run: act(clip(avatar.clips.run, /run/i)),
      wave: act(clip(avatar.clips.wave, /wave|greet/i)),
      smile: findMorph(root, avatar.smile?.morph),
      rim,
      setHologram(on: boolean) {
        ;(on ? holo : plain).forEach((m, mesh) => (mesh.material = m))
      },
      uniforms
    }
  }, [scene, animations])
}

type Props = { reducedMotion: boolean; onOpen: (id: string) => void }

export function Player({ reducedMotion, onOpen }: Props) {
  const body = useRef<RapierRigidBody>(null)
  const collider = useRef<RapierCollider>(null)
  const visual = useRef<THREE.Group>(null)
  const ring = useRef<THREE.Mesh>(null)
  const lift = useRef<THREE.Group>(null)
  const board = useRef<THREE.Group>(null)
  const marker = useRef<THREE.Mesh>(null)
  const { world, rapier } = useRapier()
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const rig = useAvatarRig()
  const pose = useMemo(startPose, [])

  const st = useRef({
    vel: new THREE.Vector3(),
    vy: 0,
    yaw: pose.yaw,
    speed: 0,
    phase: 0,
    waving: false,
    waveW: 0,
    travelled: 0,
    last: new THREE.Vector3(pose.x, pose.y + BODY_Y, pose.z),
    cam: { yaw: pose.camYaw, pitch: 0.32, dist: 7.2, target: new THREE.Vector3(pose.x, 1.5, pose.z), ready: false },
    // Cursor in -1..1 (y down) while a mouse hovers the scene, and the smoothed look offset it drives
    hover: { x: 0, y: 0, on: false },
    look: { yaw: 0, pitch: 0 },
    nearId: null as string | null,
    hologram: false,
    holoAt: -10,
    board: 0,
    roll: 0,
    lastYaw: pose.yaw,
    fov: 0
  })

  const controller = useMemo(() => {
    const c = world.createCharacterController(0.03)
    c.enableAutostep(0.42, 0.25, true)
    c.enableSnapToGround(0.45)
    c.setMaxSlopeClimbAngle((42 * Math.PI) / 180)
    c.setMinSlopeSlideAngle((55 * Math.PI) / 180)
    c.setApplyImpulsesToDynamicBodies(true)
    c.setCharacterMass(30)
    c.setSlideEnabled(true)
    return c
  }, [world])
  useEffect(() => () => world.removeCharacterController(controller), [world, controller])
  useEffect(() => {
    try {
      sessionStorage.removeItem(RETURN_KEY)
    } catch {}
  }, [])

  useEffect(() => {
    const { idle, walk, run, wave, mixer } = rig
    ;[idle, walk, run].forEach((a) => a?.reset().play())
    walk?.setEffectiveTimeScale(0)
    run?.setEffectiveTimeScale(0)
    const onFinished = (e: { action: THREE.AnimationAction }) => {
      if (e.action === wave) st.current.waving = false
    }
    mixer.addEventListener('finished', onFinished)
    return () => {
      mixer.removeEventListener('finished', onFinished)
      mixer.stopAllAction()
    }
  }, [rig])

  // Orbit (drag), zoom (wheel / pinch) on the canvas
  useEffect(() => {
    const el = gl.domElement
    const pointers = new Map<number, { x: number; y: number }>()
    let pinch = 0
    const down = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        pinch = Math.hypot(a.x - b.x, a.y - b.y)
      }
    }
    const move = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId)
      if (!p) {
        // Hovering mouse (not over HUD controls, not mid-drag) steers the view
        const h = st.current.hover
        if (e.pointerType === 'mouse' && pointers.size === 0 && e.target === el) {
          h.x = (e.clientX / window.innerWidth) * 2 - 1
          h.y = (e.clientY / window.innerHeight) * 2 - 1
          h.on = true
        }
        return
      }
      const cam = st.current.cam
      if (pointers.size === 2) {
        p.x = e.clientX
        p.y = e.clientY
        const [a, b] = [...pointers.values()]
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        if (pinch) cam.dist = THREE.MathUtils.clamp(cam.dist * (pinch / d), CAM.minDist, CAM.maxDist)
        pinch = d
        return
      }
      const k = e.pointerType === 'touch' ? 0.007 : 0.005
      cam.yaw -= (e.clientX - p.x) * k
      cam.pitch = THREE.MathUtils.clamp(cam.pitch + (e.clientY - p.y) * k * 0.8, CAM.minPitch, CAM.maxPitch)
      p.x = e.clientX
      p.y = e.clientY
    }
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId)
      pinch = 0
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const cam = st.current.cam
      cam.dist = THREE.MathUtils.clamp(cam.dist * (1 + Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 60) * 0.0025), CAM.minDist, CAM.maxDist)
    }
    const leave = () => {
      st.current.hover.on = false
    }
    document.documentElement.addEventListener('pointerleave', leave)
    window.addEventListener('blur', leave)
    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      document.documentElement.removeEventListener('pointerleave', leave)
      window.removeEventListener('blur', leave)
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      el.removeEventListener('wheel', wheel)
    }
  }, [gl])

  const wave = () => {
    const a = rig.wave
    const s = st.current
    if (!a || s.waving) return
    s.waving = true
    a.reset()
    a.setLoop(THREE.LoopOnce, 1)
    a.clampWhenFinished = true
    a.play()
    sound.play('pulse')
  }

  useBeforePhysicsStep(() => {
    const b = body.current
    const c = collider.current
    if (!b || !c) return
    const dt = world.timestep
    const s = st.current
    // Forward is wherever the camera is looking, including the mouse-look offset
    const yaw = s.cam.yaw + s.look.yaw
    const fwd = { x: -Math.sin(yaw), z: -Math.cos(yaw) }
    const right = { x: Math.cos(yaw), z: -Math.sin(yaw) }
    const pos = b.translation()
    const tp = director.teleport
    if (tp) {
      director.teleport = null
      b.setNextKinematicTranslation({ x: tp.x, y: tp.y + BODY_Y + 0.05, z: tp.z })
      s.vel.set(0, 0, 0)
      s.vy = 0
      s.yaw = tp.yaw
      s.cam.yaw = tp.yaw + Math.PI - s.look.yaw
      s.cam.target.set(tp.x, tp.y + 1.45, tp.z)
      input.target = null
      return
    }
    const riding = exploreStore.get().board

    let wx = 0
    let wz = 0
    let run = false
    const wish = director.locked ? null : moveWish()
    if (director.locked) input.target = null
    if (wish) {
      wx = right.x * wish.x + fwd.x * wish.y
      wz = right.z * wish.x + fwd.z * wish.y
      run = wish.run
      if (input.target && (wish.x || wish.y)) input.target = null
    } else if (input.target) {
      const dx = input.target.pos[0] - pos.x
      const dz = input.target.pos[2] - pos.z
      const d = Math.hypot(dx, dz)
      const stop = input.target.then ? (interactableById.get(input.target.then)?.radius ?? 1) * 0.55 : 0.25
      if (d < stop) {
        const then = input.target.then
        input.target = null
        if (then) onOpen(then)
      } else {
        // Ease in at the end so arrivals don't overshoot
        const k = Math.min(1, d / 1.2)
        wx = (dx / d) * k
        wz = (dz / d) * k
        run = input.target.run && d > 2.5
      }
    }
    const max = riding ? (run ? BOARD_BOOST : BOARD) : run ? RUN : WALK
    // The board glides: slower to speed up, slow to stop
    const lambda = riding ? (wx || wz ? 2.4 : 1.3) : wx || wz ? 10 : 14
    s.vel.x = THREE.MathUtils.damp(s.vel.x, wx * max, lambda, dt)
    s.vel.z = THREE.MathUtils.damp(s.vel.z, wz * max, lambda, dt)
    s.vy = controller.computedGrounded() ? -1 : s.vy - GRAVITY * dt

    controller.computeColliderMovement(
      c,
      { x: s.vel.x * dt, y: s.vy * dt, z: s.vel.z * dt },
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      GROUPS.player
    )
    const m = controller.computedMovement()
    const next = { x: pos.x + m.x, y: pos.y + m.y, z: pos.z + m.z }
    if (next.y < -12) {
      // Fell through somehow: back to the arrival pad
      next.x = layout.spawn.pos[0]
      next.y = BODY_Y + 0.2
      next.z = layout.spawn.pos[2]
      s.vy = 0
    }
    b.setNextKinematicTranslation(next)
    s.speed = Math.hypot(m.x, m.z) / dt
    live.vel.x = s.vel.x
    live.vel.z = s.vel.z
    if (Math.hypot(s.vel.x, s.vel.z) > 0.3) s.yaw = dampAngle(s.yaw, Math.atan2(s.vel.x, s.vel.z), riding ? 6 : 12, dt)
  })

  const tmp = useMemo(() => ({ p: new THREE.Vector3(), d: new THREE.Vector3(), want: new THREE.Vector3() }), [])
  const camProbe = useMemo(() => new rapier.Ball(0.35), [rapier])

  useFrame((frame, delta) => {
    const dt = Math.min(delta, 0.05)
    const s = st.current
    const v = visual.current
    if (!v) return
    v.getWorldPosition(tmp.p)
    const feet = tmp.p

    // --- hoverboard: lift the avatar onto the deck, lean into turns, bob
    const riding = exploreStore.get().board
    s.board = THREE.MathUtils.damp(s.board, riding ? 1 : 0, 6, dt)
    const turn = Math.atan2(Math.sin(s.yaw - s.lastYaw), Math.cos(s.yaw - s.lastYaw)) / Math.max(dt, 1e-3)
    s.lastYaw = s.yaw
    s.roll = THREE.MathUtils.damp(s.roll, riding ? THREE.MathUtils.clamp(-turn * 0.12, -0.35, 0.35) : 0, 5, dt)
    const bob = Math.sin(frame.clock.elapsedTime * 3.2) * 0.03 * s.board
    if (lift.current) {
      lift.current.position.y = BODY_LIFT_OFFSET + BOARD_LIFT * s.board + bob
      lift.current.rotation.z = s.roll * s.board
    }
    if (board.current) {
      board.current.visible = s.board > 0.02
      board.current.scale.setScalar(Math.max(0.001, s.board))
      board.current.position.y = 0.14 + bob
      board.current.rotation.set(0, s.yaw, s.roll)
    }

    // --- avatar animation: idle → walk → run by ground speed, shared gait phase (standing still on the board)
    const speed = riding ? 0 : s.speed
    const idleW = 1 - THREE.MathUtils.smoothstep(speed, 0.15, 0.7)
    const runW = THREE.MathUtils.smoothstep(speed, 2.8, 4.4)
    const walkW = Math.max(0, 1 - idleW - runW)
    if (input.wave) {
      input.wave = false
      wave()
    }
    s.waveW = THREE.MathUtils.damp(s.waveW, s.waving && speed < 0.5 ? 1 : 0, 8, dt)
    if (s.waving && speed > 0.8) s.waving = false
    const bodyW = 1 - s.waveW
    rig.idle?.setEffectiveWeight(idleW * bodyW)
    rig.walk?.setEffectiveWeight(walkW * bodyW)
    rig.run?.setEffectiveWeight(runW * bodyW)
    rig.wave?.setEffectiveWeight(s.waveW)
    if (!s.waving && s.waveW < 0.01) rig.wave?.stop()
    if (avatar.smile) setMorph(rig.smile, THREE.MathUtils.lerp(avatar.smile.rest, avatar.smile.wave, s.waveW))
    const { walk, run } = rig
    if (walk && run && walkW + runW > 0.001) {
      const walkRate = THREE.MathUtils.clamp(speed / WALK_CLIP_SPEED, 0.6, 1.8) / walk.getClip().duration
      const runRate = THREE.MathUtils.clamp(speed / RUN_CLIP_SPEED, 0.75, 1.5) / run.getClip().duration
      const before = s.phase
      s.phase = (s.phase + dt * THREE.MathUtils.lerp(walkRate, runRate, runW / (walkW + runW))) % 1
      if (walkW + runW > 0.4 && (s.phase < before || (before < 0.5 && s.phase >= 0.5))) sound.step(onGrass(feet.x, feet.z) ? 'grass' : 'stone')
      walk.time = s.phase * walk.getClip().duration
      run.time = s.phase * run.getClip().duration
    }
    rig.mixer.update(dt)
    rig.root.rotation.y = s.yaw
    rig.uniforms.uTime.value = frame.clock.elapsedTime

    const holo = exploreStore.get().hologram
    if (holo !== s.hologram) {
      s.hologram = holo
      s.holoAt = frame.clock.elapsedTime
      rig.setHologram(holo)
    }
    // Scan the hologram in from the feet up after switching it on
    const scan = (frame.clock.elapsedTime - s.holoAt) / 1.1
    // Teleports and cinematics scan the avatar out and back in (director.reveal)
    const reveal = director.reveal < 0.999 ? feet.y - 0.05 + director.reveal * 2.15 : 99
    rig.uniforms.uReveal.value = Math.min(reveal, s.hologram && scan < 1 ? feet.y + scan * 2.1 : 99)
    rig.rim.uReveal.value = reveal
    rig.rim.uTime.value = frame.clock.elapsedTime

    // --- shared state for the HUD, interactions, zones, shards
    live.pos.x = feet.x
    live.pos.y = feet.y
    live.pos.z = feet.z
    live.yaw = s.yaw
    live.camYaw = s.cam.yaw + s.look.yaw
    s.travelled += Math.min(1, feet.distanceTo(s.last))
    s.last.copy(feet)
    if (s.travelled > 4) exploreStore.unlock('first-steps')

    let near: string | null = null
    let best = Infinity
    for (const it of interactables) {
      if (director.locked || Math.abs(feet.y - it.pos[1]) > 1.4) continue
      const d = Math.hypot(feet.x - it.pos[0], feet.z - it.pos[2])
      if (d < it.radius && d < best) {
        best = d
        near = it.id
      }
    }
    const store = exploreStore.get()
    if (near !== store.near) {
      exploreStore.set({ near })
      if (near) sound.play('blip')
    }
    if (store.card) {
      const it = interactableById.get(store.card)
      if (it && Math.hypot(feet.x - it.pos[0], feet.z - it.pos[2]) > it.radius + 2) exploreStore.set({ card: null })
    }
    if (input.interact) {
      input.interact = false
      if (near && !director.locked) onOpen(near)
    }
    let zone: string | null = null
    for (const z of layout.zones) {
      if (Math.hypot(feet.x - z.center[0], feet.z - z.center[1]) < z.radius) zone = z.id
    }
    if (zone) exploreStore.visit(zone)
    else if (store.zone) exploreStore.set({ zone: null })
    layout.shards.forEach((p, i) => {
      if (store.shards.includes(i)) return
      if (Math.hypot(feet.x - p[0], feet.z - p[2]) < 1.1 && Math.abs(feet.y - p[1]) < 1.6) {
        sound.play('approve')
        exploreStore.collect(i)
      }
    })

    // Ground ring under the player and the click-to-move marker
    if (ring.current) ring.current.rotation.z += dt * 0.6
    if (marker.current) {
      const t = input.target
      marker.current.visible = !!t
      if (t) {
        marker.current.position.set(t.pos[0], 0.03, t.pos[2])
        const pulse = 1 + 0.12 * Math.sin(frame.clock.elapsedTime * 6)
        marker.current.scale.setScalar(pulse)
      }
    }

    // --- third-person camera with scenery collision
    const cam = s.cam
    const h = s.hover
    const hx = h.on ? h.x : 0
    const hy = h.on ? h.y : 0
    s.look.yaw = THREE.MathUtils.damp(s.look.yaw, -hx * LOOK_YAW, 4, dt)
    s.look.pitch = THREE.MathUtils.damp(s.look.pitch, hy * LOOK_PITCH, 4, dt)
    // Keep turning while the cursor rests near a side edge (not down by the minimap or joystick)
    if (h.on && Math.abs(hx) > EDGE && Math.abs(hy) < 0.65) cam.yaw -= Math.sign(hx) * ((Math.abs(hx) - EDGE) / (1 - EDGE)) * EDGE_TURN * dt
    const viewYaw = cam.yaw + s.look.yaw
    const viewPitch = THREE.MathUtils.clamp(cam.pitch + s.look.pitch, CAM.minPitch, CAM.maxPitch)
    tmp.want.set(feet.x, feet.y + 1.45, feet.z)
    if (!cam.ready) cam.target.copy(tmp.want)
    else cam.target.x = THREE.MathUtils.damp(cam.target.x, tmp.want.x, 10, dt)
    cam.target.y = cam.ready ? THREE.MathUtils.damp(cam.target.y, tmp.want.y, 6, dt) : tmp.want.y
    cam.target.z = cam.ready ? THREE.MathUtils.damp(cam.target.z, tmp.want.z, 10, dt) : tmp.want.z
    tmp.d.set(Math.sin(viewYaw) * Math.cos(viewPitch), Math.sin(viewPitch), Math.cos(viewYaw) * Math.cos(viewPitch))
    const boardDist = cam.dist * (1 + 0.22 * s.board)
    let dist = boardDist
    // A small sphere (not a thin ray) so posts and lamp heads beside the line of sight also push the camera in
    const hit = world.castShape(cam.target, IDENTITY, tmp.d, camProbe, 0, boardDist, false, undefined, SCENERY_ONLY)
    if (hit) dist = Math.max(0.8, hit.time_of_impact - 0.05)
    const want = tmp.want.copy(cam.target).addScaledVector(tmp.d, dist)
    director.chase.pos.copy(want)
    director.chase.look.copy(cam.target)
    director.chase.pitch = cam.pitch
    director.chase.dist = cam.dist
    const shot = director.shot
    if (shot) {
      camera.position.copy(shot.pos)
      camera.lookAt(shot.look)
      director.cam.look.copy(shot.look)
    } else {
      // After a cinematic the chase camera eases back in instead of snapping
      const k = director.release > 0 ? 3 : 14
      director.release = Math.max(0, director.release - dt)
      if (!cam.ready || reducedMotion) camera.position.copy(want)
      else camera.position.lerp(want, 1 - Math.exp(-k * dt))
      director.cam.look.lerp(cam.target, director.release > 0 ? 1 - Math.exp(-4 * dt) : 1)
      camera.lookAt(director.cam.look)
    }
    director.cam.pos.copy(camera.position)
    cam.ready = true
    // Field of view: base lens + cinematic kicks + a little speed rush on the board
    const fov = director.baseFov + director.fovKick + s.board * Math.min(10, s.speed * 0.9)
    s.fov = THREE.MathUtils.damp(s.fov || fov, fov, 8, dt)
    const pc = camera as THREE.PerspectiveCamera
    if (Math.abs(pc.fov - s.fov) > 0.01) {
      pc.fov = s.fov
      pc.updateProjectionMatrix()
    }
    if (!store.ready) exploreStore.set({ ready: true })
    sound.setSpeed(Math.min(s.speed * (riding ? 2.2 : 1.4), 14))
    sound.setBoard(riding ? s.speed : 0)
  })

  return (
    <>
      <RigidBody
        ref={body}
        type="kinematicPosition"
        colliders={false}
        position={[pose.x, pose.y + BODY_Y + 0.05, pose.z]}
        enabledRotations={[false, false, false]}
      >
        <CapsuleCollider ref={collider} args={[HALF, RADIUS]} collisionGroups={GROUPS.player} />
        <group ref={visual} position={[0, -BODY_Y, 0]}>
          <group ref={lift}>
            <group scale={rig.scale}>
              <primitive object={rig.root} position={rig.offset.clone().divideScalar(rig.scale)} />
            </group>
          </group>
          <group ref={board} visible={false}>
            <Hoverboard />
          </group>
          <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
            <ringGeometry args={[0.46, 0.5, 48, 1, 0, Math.PI * 1.6]} />
            <meshBasicMaterial color={[0.4, 2.2, 2.6]} transparent opacity={0.8} depthWrite={false} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
            <circleGeometry args={[0.55, 32]} />
            <meshBasicMaterial color="#000000" transparent opacity={0.45} depthWrite={false} />
          </mesh>
          <pointLight position={[0, 2.6, 1.2]} intensity={5} distance={6} color="#ffe2c4" />
        </group>
      </RigidBody>
      <mesh ref={marker} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.3, 0.38, 32]} />
        <meshBasicMaterial color={[0.5, 2.4, 2.8]} transparent opacity={0.9} depthWrite={false} />
      </mesh>
    </>
  )
}
