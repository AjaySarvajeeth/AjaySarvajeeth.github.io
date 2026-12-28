'use client'

import { Html, useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import * as THREE from 'three'
import { isBootDone } from '@/components/boot/store'
import { projectStore } from '@/components/projects/store'
import { sound } from '@/components/sound/engine'
import type { AvatarConfig } from '@/data/avatar'
import { findMorph, setMorph } from './expression'
import { applyHologram } from './holo'
import { ACCENT } from './textures'
import { isUiTarget, scenePointer } from './pointer'
import { sceneState } from './sceneState'
import { CAPSULE_POS, CERTS_STAND, PANELS_POS, world } from './world'
import type { PoseMode } from './world'

const HEAD_RE = /head(_?\d+)?$/i
const NECK_RE = /neck(_?\d+)?$/i
const INTRO_SECONDS = 1.8
/** Idle time after the last scroll before a half-finished materialize/dissolve completes */
const SETTLE_MS = 350
/** Ground speed (units/s) each in-place clip looks right at, at its natural playback rate */
const WALK_SPEED = 1.45
const RUN_SPEED = 3.9
const HOP_HEIGHT = 0.3
const HOP_TIME = 0.6
/** Clicking the avatar runs through these in turn */
const CLICK_CYCLE = ['wave', 'Nod', 'hop', 'Cast'] as const
type Move = (typeof CLICK_CYCLE)[number]
/** Greetings when it lands back on the hero platform (the first one is always a wave) */
const GREETINGS: Move[] = ['Nod', 'Cast', 'wave', 'hop']
/** Idle personality while it stands still for a while, by pose */
const IDLES: Record<string, string[]> = {
  hero: ['IdleArms', 'IdleListen', 'Nod'],
  present: ['IdleListen', 'IdleArms'],
  open: ['IdleArms', 'IdleListen'],
  walk: ['IdleArms', 'IdleListen']
}
const now = () => performance.now() / 1000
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

/** Loads the extra action clips (gestures, sitting, idles) after the avatar itself. */
function ActionClips({ url, onLoad }: { url: string; onLoad: (clips: THREE.AnimationClip[]) => void }) {
  const { animations } = useGLTF(url, false, true)
  useEffect(() => onLoad(animations), [animations, onLoad])
  return null
}

/** The extra clips are optional: if they fail to load, the avatar keeps its core clips (and the scene stays up) */
class Optional extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

/** A clip layered over the body (gestures, nods, idle variations) */
type Overlay = {
  name: string
  action: THREE.AnimationAction
  until: number
  w: number
  target: number
  contactAt: number
  onContact?: () => void
  /** Yaw to turn to while it plays */
  face?: number
  mode: PoseMode | null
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

  const [extraClips, setExtraClips] = useState<THREE.AnimationClip[]>([])
  const [loadExtra, setLoadExtra] = useState(false)
  useEffect(() => {
    if (!config.actionsUrl || !animate) return
    // Fetch the extra clips once the avatar is up, so they never delay the first paint
    // (started here rather than during render, where the loader would update the boot progress store)
    const id = window.setTimeout(() => {
      useGLTF.preload(config.actionsUrl!, false, true)
      setLoadExtra(true)
    }, 1200)
    return () => window.clearTimeout(id)
  }, [config.actionsUrl, animate])
  const extra = useMemo(() => {
    const map = new Map<string, THREE.AnimationAction>()
    for (const clip of extraClips) map.set(clip.name, mixer.clipAction(clip))
    return map
  }, [extraClips, mixer])

  const state = useRef({
    yaw: 0,
    pitch: 0,
    waving: false,
    waveW: 0,
    phase: 0,
    intro: 0,
    vis: 0,
    armed: true,
    request: sceneState.waveRequestAt,
    overlay: null as Overlay | null,
    // the overlay being replaced, faded out under the new one
    fading: null as Overlay | null,
    mode: null as PoseMode | null,
    modeT: 0,
    sitW: 0,
    talk: false,
    talkW: 0,
    talkT: 0,
    idleT: 0,
    idleNext: 9,
    lastIdle: '',
    clicks: 0,
    greets: 0,
    hopAt: -1,
    hopY: 0,
    tapped: false,
    lastTap: -10,
    projectPing: -10,
    opened: false,
    callT: 0,
    nodReq: -10,
    nodDone: -10,
    lastNod: -10,
    copyReq: -10,
    copyDone: -10,
    smileUntil: -10,
    boostW: 0,
    bubble: 0,
    hoverEl: null as Element | null
  })
  const holo = useMemo(() => applyHologram(scene), [scene])
  // A slim holo-phone that appears in the right hand while it takes a call at Contact
  const phone = useMemo(() => {
    const g = new THREE.Group()
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.145, 0.009),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(ACCENT.cyan).multiplyScalar(1.3), toneMapped: false })
    )
    g.add(slab)
    // Between the palm and the ear (+z points from the palm toward the head in this call pose)
    g.position.set(0.02, 0.09, 0.055)
    g.visible = false
    return g
  }, [])
  useEffect(() => {
    const hand = findBone(scene, undefined, /RightHand$/)
    hand?.add(phone)
    return () => {
      hand?.remove(phone)
    }
  }, [scene, phone])
  useEffect(
    () => () =>
      phone.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh) {
          m.geometry.dispose()
          ;(m.material as THREE.Material).dispose()
        }
      }),
    [phone]
  )
  const root = useRef<THREE.Group>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const headNdc = useMemo(() => new THREE.Vector3(), [])
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  // The canvas listens on <body>, so Html would mount there and scroll away; keep it in the fixed canvas wrapper
  const overlayRoot = useMemo(() => ({ current: gl.domElement.parentElement as HTMLElement }), [gl])

  /** Layer a clip over the body; a one-shot unless `hold` (seconds) loops it. */
  const playOverlay = useCallback(
    (name: string, opts: { speed?: number; hold?: number; from?: number; contact?: number; onContact?: () => void; face?: number } = {}) => {
      const s = state.current
      const action = extra.get(name)
      if (!action) return false
      const prev = s.overlay
      if (prev && prev.action !== action) {
        s.fading?.action.stop()
        s.fading = prev
        prev.target = 0
      }
      const speed = opts.speed ?? 1
      const dur = action.getClip().duration
      const loop = opts.hold !== undefined
      action.reset()
      action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity)
      action.clampWhenFinished = true
      action.setEffectiveTimeScale(speed)
      action.time = opts.from ?? 0
      action.play()
      const t = now()
      s.overlay = {
        name,
        action,
        until: t + Math.max(0.2, (loop ? opts.hold! : (dur - (opts.from ?? 0)) / speed) - 0.12),
        w: prev?.action === action ? prev.w : 0,
        target: 1,
        contactAt: opts.contact !== undefined ? t + (dur * opts.contact - (opts.from ?? 0)) / speed : -1,
        onContact: opts.onContact,
        face: opts.face,
        mode: world.walker.mode
      }
      action.setEffectiveWeight(s.overlay.w)
      s.idleT = 0
      return true
    },
    [extra]
  )

  const wave = useCallback(() => {
    const { wave: waveAction } = actions
    const s = state.current
    if (!waveAction || s.waving || world.walker.mode === 'sit') return
    s.waving = true
    if (s.overlay) s.overlay.target = 0
    if (world.walker.pos.distanceTo(world.avatarAt) < 0.8) {
      sceneState.pulseAt = performance.now()
      sound.play('pulse')
    }
    waveAction.reset()
    waveAction.setLoop(THREE.LoopOnce, 1)
    waveAction.clampWhenFinished = true
    waveAction.play()
  }, [actions])

  const move = useCallback(
    (m: Move) => {
      const s = state.current
      if (m === 'wave' || !extra.size) return wave()
      if (m === 'Nod') return void playOverlay('Nod')
      if (m === 'Cast') {
        // A flourish that sends a shockwave across the platform
        return void playOverlay('Cast', {
          contact: 0.55,
          onContact: () => {
            sceneState.pulseAt = performance.now()
            sound.play('warp')
          }
        })
      }
      if (playOverlay('JumpLoop', { hold: HOP_TIME + 0.1 })) {
        s.hopAt = now()
        sound.play('whoosh')
      }
    },
    [extra, playOverlay, wave]
  )

  const click = useCallback(() => {
    const s = state.current
    // Seated: it starts chatting instead
    if (world.walker.mode === 'sit') {
      s.talk = true
      s.talkT = 0
      return
    }
    if (s.waving || s.hopAt > 0 || (s.overlay && s.overlay.contactAt > 0 && s.overlay.target > 0)) return
    move(CLICK_CYCLE[s.clicks++ % CLICK_CYCLE.length])
  }, [move])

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
      s.overlay = s.fading = null
      sceneState.edgeActive = false
      sceneState.capsuleOpen = false
      world.walker.face = null
    }
  }, [scene, mixer, actions, animate])

  // Page → avatar cues: project changes (presenting), Contact link hovers (nod), copying the email
  useEffect(() => {
    const s = state.current
    let last = projectStore.get()
    const unsub = projectStore.subscribe(() => {
      const next = projectStore.get()
      if (next.active !== last.active || (next.hovered !== null && next.hovered !== last.hovered)) s.projectPing = now()
      last = next
    })
    const onOver = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.('#contact a, #contact button') ?? null
      if (el && el !== s.hoverEl) s.nodReq = now()
      s.hoverEl = el
    }
    const onCopy = () => {
      s.copyReq = now()
    }
    document.addEventListener('pointerover', onOver)
    window.addEventListener('avatar:copied', onCopy)
    return () => {
      unsub()
      document.removeEventListener('pointerover', onOver)
      window.removeEventListener('avatar:copied', onCopy)
    }
  }, [])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const s = state.current
    const h = config.height
    const t = now()
    const wk = world.walker
    look.neck?.restore()
    look.head?.restore()

    const mode = animate ? wk.mode : null
    if (mode !== s.mode) {
      s.mode = mode
      s.modeT = 0
      s.tapped = false
      s.callT = 0
    }
    s.modeT += dt

    // --- overlay layer (gestures, nods, idle variations) and the one it's replacing
    const ov = s.overlay
    if (ov) {
      if (ov.onContact && ov.contactAt > 0 && t >= ov.contactAt) {
        ov.onContact()
        ov.onContact = undefined
      }
      if (t >= ov.until || wk.speed > 0.6 || ov.mode !== mode) ov.target = 0
      ov.w = THREE.MathUtils.damp(ov.w, ov.target, ov.target ? 9 : 6, dt)
      ov.action.setEffectiveWeight(ov.w)
      if (ov.target === 0 && ov.w < 0.02) {
        ov.action.stop()
        s.overlay = null
      }
    }
    const fd = s.fading
    if (fd) {
      fd.w = THREE.MathUtils.damp(fd.w, 0, 8, dt)
      fd.action.setEffectiveWeight(fd.w)
      if (fd.w < 0.02) {
        fd.action.stop()
        s.fading = null
      }
    }
    wk.face = s.overlay && s.overlay.target > 0 && s.overlay.face !== undefined ? s.overlay.face : null
    const layer = Math.min(1, (s.overlay?.w ?? 0) + (s.fading?.w ?? 0))
    const call = s.overlay?.name === 'IdlePhone' ? s.overlay.w : s.fading?.name === 'IdlePhone' ? s.fading.w : 0
    phone.visible = call > 0.35
    phone.scale.setScalar(THREE.MathUtils.smoothstep(call, 0.35, 0.8))

    // --- hop: an airborne pose on a little parabola, then a landing
    if (s.hopAt > 0) {
      const k = (t - s.hopAt - 0.05) / HOP_TIME
      s.hopY = k > 0 && k < 1 ? 4 * HOP_HEIGHT * k * (1 - k) : 0
      if (k >= 1) {
        s.hopAt = -1
        playOverlay('JumpLand', { speed: 1.8, from: 0.15 })
        sound.play('step')
        if (wk.pos.distanceTo(world.avatarAt) < 0.8) sceneState.pulseAt = performance.now()
      }
    }
    if (root.current) root.current.position.y = s.hopY

    // --- seated (About): idles, and now and then talks with its hands
    const sitA = extra.get('SitIdle')
    const talkA = extra.get('SitTalk')
    const sitting = mode === 'sit' && !!sitA
    s.sitW = THREE.MathUtils.damp(s.sitW, sitting ? 1 : 0, sitting ? 3.5 : 6, dt)
    if (sitting) {
      s.talkT += dt
      if (s.talkT > (s.talk ? 7 : 5)) {
        s.talk = !s.talk
        s.talkT = 0
      }
    }
    s.talkW = THREE.MathUtils.damp(s.talkW, sitting && s.talk ? 1 : 0, 2.5, dt)
    for (const [a, w] of [
      [sitA, s.sitW * (1 - s.talkW)],
      [talkA, s.sitW * s.talkW]
    ] as const) {
      if (!a) continue
      if (w > 0.002) {
        if (!a.isRunning()) a.reset().play()
        a.setEffectiveWeight(w)
      } else if (a.isRunning()) a.stop()
    }

    // idle → walk → run by ground speed; walk and run share one gait phase so blends don't stutter
    const speed = animate ? wk.speed : 0
    const idleW = 1 - THREE.MathUtils.smoothstep(speed, 0.12, 0.6)
    const runW = THREE.MathUtils.smoothstep(speed, 2.1, 3.3)
    const walkW = Math.max(0, 1 - idleW - runW)
    s.waveW = animate ? THREE.MathUtils.damp(s.waveW, s.waving ? 1 : 0, 8, dt) : 0
    s.boostW = THREE.MathUtils.damp(s.boostW, t < s.smileUntil ? 1 : 0, 5, dt)
    // A relaxed smile that broadens while waving (or when you copy the email)
    if (config.smile) setMorph(smile, THREE.MathUtils.lerp(config.smile.rest, config.smile.wave, Math.max(s.waveW, s.boostW)))
    // Locomotion fills in whatever the overlay and seated layers leave
    const free = (1 - layer) * (1 - s.sitW)
    const body = (1 - s.waveW) * free
    actions.idle?.setEffectiveWeight(idleW * body)
    actions.walk?.setEffectiveWeight(walkW * body)
    actions.run?.setEffectiveWeight(runW * body)
    actions.wave?.setEffectiveWeight(s.waveW * free)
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
    holo.uReveal.value = wk.pos.y + s.hopY + edge
    holo.uTime.value += dt
    if (root.current) root.current.visible = reveal > 0.002
    sceneState.edgeY = edge
    // The platform only reacts (beam, motes) when the avatar (de)materializes on it
    const onPlatform = wk.pos.distanceTo(world.avatarAt) < 0.8
    const wasActive = sceneState.edgeActive
    sceneState.edgeActive = animate && onPlatform && edge > -0.05 && edge < h + 0.1
    if (sceneState.edgeActive && !wasActive && reveal < 0.5 && target > 0.5) sound.play('materialize')

    // "Let's talk" bubble while it waits for you at Contact
    const ready = animate && reveal > 0.98 && speed < 0.2
    s.bubble = THREE.MathUtils.damp(s.bubble, ready && mode === 'contact' && s.modeT > 1.4 ? 1 : 0, 6, dt)
    if (bubble.current) {
      bubble.current.style.opacity = s.bubble.toFixed(3)
      bubble.current.style.transform = `translateY(${((1 - s.bubble) * 10).toFixed(1)}px) scale(${(0.85 + s.bubble * 0.15).toFixed(3)})`
    }

    // Certifications: the capsule closes again once the avatar has walked away from it
    if (Math.hypot(wk.pos.x - CERTS_STAND.x, wk.pos.z - CERTS_STAND.z) > 1) {
      s.opened = false
      sceneState.capsuleOpen = false
    }

    if (!animate || reveal < 0.002) return
    const pulse = Math.max(0, 1 - (performance.now() - sceneState.pulseAt) / 1200)
    holo.uRim.value = 0.45 + pulse * 0.9

    // Greet whenever the avatar settles on a platform facing you (page load, back at the top, arriving at Contact)
    if (reveal > 0.985 && s.armed && wk.home) {
      s.armed = false
      if (mode === 'hero' && s.greets++ > 0) move(GREETINGS[(s.greets - 2) % GREETINGS.length])
      else wave()
    } else if (reveal < 0.2 || speed > 1) {
      s.armed = true
    }
    // Something on the page asked the avatar to greet the visitor
    if (sceneState.waveRequestAt !== s.request) {
      s.request = sceneState.waveRequestAt
      if (reveal > 0.98 && wk.home) wave()
    }

    if (ready && extra.size && !s.waving && s.hopAt < 0) {
      // Copying the email: a nod and a big smile
      if (s.copyReq > s.copyDone) {
        s.copyDone = s.copyReq
        if (mode !== 'sit') {
          playOverlay('Nod')
          s.smileUntil = t + 1.8
          sound.play('approve')
        }
      }
      // Hovering a contact link: an approving nod
      if (s.nodReq > s.nodDone) {
        s.nodDone = s.nodReq
        if (mode === 'contact' && t - s.lastNod > 1.2 && s.overlay?.name !== 'Nod') {
          s.lastNod = t
          playOverlay('Nod')
        }
      }

      if (mode === 'present') {
        // Projects: taps the carousel when it moves on (or you point at a project), facing the screens
        const wantTap = (!s.tapped && s.modeT > 0.5) || s.projectPing > s.lastTap
        if (wantTap && t - s.lastTap > 2.2 && s.overlay?.name !== 'Interact') {
          s.tapped = true
          s.lastTap = t
          playOverlay('Interact', {
            speed: 1.45,
            contact: 0.42,
            face: Math.atan2(PANELS_POS.x - wk.pos.x, PANELS_POS.z - wk.pos.z),
            onContact: () => sound.play('tick')
          })
        }
      } else if (mode === 'open' && !s.opened && s.modeT > 0.35) {
        // Certifications: open the capsule; the badges burst out as the lid pops
        s.opened = true
        playOverlay('Open', {
          speed: 1.25,
          contact: 0.5,
          face: Math.atan2(CAPSULE_POS.x - wk.pos.x, CAPSULE_POS.z - wk.pos.z),
          onContact: () => {
            sceneState.capsuleOpen = true
            sceneState.capsuleAt = performance.now()
            sound.play('unlock')
          }
        })
      } else if (mode === 'contact' && !s.overlay && s.modeT > 1.6) {
        // Contact: after the wave it takes a call, listens a moment, then takes another
        s.callT += dt
        if (s.callT > 0.8) {
          s.callT = 0
          s.lastIdle = s.lastIdle === 'IdlePhone' ? 'IdleListen' : 'IdlePhone'
          playOverlay(s.lastIdle, { hold: s.lastIdle === 'IdlePhone' ? 8 + Math.random() * 3 : 3.5 })
        }
      }

      // Idle personality after standing still a while
      const pool = mode === 'sit' || mode === 'contact' ? null : IDLES[mode ?? 'walk']
      s.idleT = pool && speed < 0.1 && !s.overlay ? s.idleT + dt : 0
      if (pool && s.idleT > s.idleNext) {
        s.idleT = 0
        s.idleNext = 8 + Math.random() * 6
        const options = pool.filter((c) => c !== s.lastIdle)
        const pick = options[Math.floor(Math.random() * options.length)]
        s.lastIdle = pick
        playOverlay(pick, pick === 'Nod' ? {} : { hold: 4.5 + Math.random() * 2 })
      }
    }

    // Aim from where the head actually is on screen, so layout/lens shift doesn't skew tracking
    if (root.current) root.current.localToWorld(headNdc.set(0, h * 0.92, 0)).project(camera)
    const dx = THREE.MathUtils.clamp((scenePointer.x - headNdc.x) * 0.6, -0.8, 0.8)
    const dy = THREE.MathUtils.clamp((scenePointer.y - headNdc.y) * 0.5, -0.45, 0.45)
    // Only track the cursor while standing still (and not busy with something it's facing)
    const lookW = idleW * (1 - (s.overlay?.face !== undefined ? s.overlay.w : 0))
    s.yaw = THREE.MathUtils.damp(s.yaw, dx * lookW, 4, dt)
    s.pitch = THREE.MathUtils.damp(s.pitch, -dy * lookW, 4, dt)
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
      {loadExtra && config.actionsUrl ? (
        <Optional>
          <Suspense fallback={null}>
            <ActionClips url={config.actionsUrl} onLoad={setExtraClips} />
          </Suspense>
        </Optional>
      ) : null}
      {animate ? (
        <Html
          position={[0.34, config.height + 0.02, 0]}
          center
          portal={overlayRoot}
          zIndexRange={[5, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div
            ref={bubble}
            style={{ opacity: 0 }}
            className="whitespace-nowrap rounded-2xl rounded-bl-sm border border-cyan-300/40 bg-slate-950/70 px-3 py-1.5 font-mono text-xs tracking-wide text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.35)] backdrop-blur"
          >
            Let&apos;s talk <span className="text-cyan-300">→</span>
          </div>
        </Html>
      ) : null}
      {/* Cheap invisible hit area instead of raycasting the skinned mesh */}
      <mesh
        visible={false}
        position={[0, config.height / 2, 0]}
        onClick={(e) => {
          if (!interactive(e)) return
          e.stopPropagation()
          click()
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
