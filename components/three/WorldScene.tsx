'use client'

import { PerformanceMonitor, useProgress } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useRouter } from 'next/navigation'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { bootStore, isBootDone } from '@/components/boot/store'
import { avatar } from '@/data/avatar'
import { Avatar } from './Avatar'
import { Bloom } from './Bloom'
import { DeepNet } from './DeepNet'
import { Dust } from './Dust'
import { endFlight, flightProgress, setFlightNavigator, startFlight } from './flight'
import { scenePointer, useScenePointer } from './pointer'
import { ProjectHolos } from './ProjectHolos'
import { Rail } from './Rail'
import { SkillGalaxy } from './SkillGalaxy'
import { Stage } from './Stage'
import { ACCENT } from './textures'
import { Veil } from './Veil'
import {
  CONTACT_POS,
  HERO_POS,
  PANELS_POS,
  WALK_LEAD,
  measureStations,
  smootherstep,
  world,
  type MeasuredStation,
  type Params
} from './world'

const lerp = THREE.MathUtils.lerp
const clamp = THREE.MathUtils.clamp
const PARAM_KEYS: Array<keyof Params> = ['avatar', 'stage', 'net', 'galaxy', 'rail', 'panels', 'veilBase', 'veilOut']
const INTRO_PULLBACK = 2.2
/** Camera distance in front of a project screen at the end of the dive: the screen overfills the view */
const DIVE_DISTANCE = 1.1
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

function dampAngle(current: number, target: number, lambda: number, dt: number) {
  const diff = THREE.MathUtils.euclideanModulo(target - current + Math.PI, Math.PI * 2) - Math.PI
  return current + diff * (1 - Math.exp(-lambda * dt))
}

/** Scroll position → camera pose, lens shift and scene parameters, every frame. */
function TimelineDriver({ animate, active }: { animate: boolean; active: boolean }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const invalidate = useThree((s) => s.invalidate)
  const stations = useRef<MeasuredStation[]>([])
  const tmp = useMemo(
    () => ({
      pos: new THREE.Vector3(),
      target: new THREE.Vector3(),
      prev: new THREE.Vector3(),
      dive: new THREE.Vector3(),
      rectA: new THREE.Vector4(),
      rectB: new THREE.Vector4()
    }),
    []
  )
  const motion = useRef({ intro: animate ? 0 : 1, px: 0, py: 0, ready: false, walkerReady: false })

  useEffect(() => {
    if (!active) return
    const measure = () => {
      stations.current = measureStations()
      invalidate()
    }
    measure()
    // Layout keeps settling (fonts, images, reveals), so re-measure whenever the page resizes
    const ro = new ResizeObserver(measure)
    ro.observe(document.body)
    const onScroll = () => invalidate()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', onScroll)
    }
  }, [active, invalidate])

  useFrame((state, delta) => {
    const S = stations.current
    if (!S.length) return
    const dt = Math.min(delta, 0.05)
    const vw = state.size.width
    const vh = state.size.height
    const sy = window.scrollY
    const compact = vw / vh < 1.15
    world.compact = compact

    let i = 0
    while (i < S.length - 2 && sy >= S[i + 1].key) i++
    const a = S[i]
    const b = S[Math.min(i + 1, S.length - 1)]
    const u = b === a ? 0 : clamp((sy - a.key) / (b.key - a.key), 0, 1)
    // Reduced motion: no camera flights, just cut between stations halfway
    const e = animate ? smootherstep(u) : u < 0.5 ? 0 : 1

    // Camera pose with an arc between stations
    const camA = (compact && a.def.compactCamera) || a.def.camera
    const camB = (compact && b.def.compactCamera) || b.def.camera
    const { pos, target } = tmp
    pos.set(
      lerp(camA[0], camB[0], e),
      lerp(camA[1], camB[1], e) + Math.sin(Math.PI * e) * (b.def.arc ?? 0.5),
      lerp(camA[2], camB[2], e)
    )
    target.set(
      lerp(a.def.target[0], b.def.target[0], e),
      lerp(a.def.target[1], b.def.target[1], e),
      lerp(a.def.target[2], b.def.target[2], e)
    )

    const m = motion.current
    if (animate) {
      m.px = THREE.MathUtils.damp(m.px, clamp(scenePointer.x, -1, 1), 3, dt)
      m.py = THREE.MathUtils.damp(m.py, clamp(scenePointer.y, -1, 1), 3, dt)
      pos.x += m.px * 0.25
      pos.y += m.py * 0.12
      // First visit: ease in from a little further back (after the boot overlay, if it plays)
      if (isBootDone()) m.intro = Math.min(1, m.intro + dt * 0.5)
      pos.z += (1 - (1 - Math.pow(1 - m.intro, 3))) * INTRO_PULLBACK * clamp(1 - sy / vh, 0, 1)
    }

    // Dive into a project's hologram screen: blend from the scroll pose to just in front of it
    const dive = world.flight ? easeInOutCubic(flightProgress()) : 0
    if (dive > 0) {
      pos.lerp(tmp.dive.set(PANELS_POS.x, PANELS_POS.y, PANELS_POS.z + DIVE_DISTANCE), dive)
      pos.y += Math.sin(Math.PI * dive) * 0.5
      target.lerp(PANELS_POS, dive)
    }

    if (m.ready && dt > 0) world.velocity.subVectors(pos, tmp.prev).divideScalar(dt)
    else world.velocity.set(0, 0, 0)
    world.speed = animate ? world.velocity.length() : 0
    tmp.prev.copy(pos)
    m.ready = true

    camera.position.copy(pos)
    camera.lookAt(target)

    // Lens shift: project the focal point into the active slot so 3D content sits in the layout.
    // Slot boxes are read live: cheap for two elements, and correct for sticky slots.
    const boxA = a.el?.getBoundingClientRect() ?? null
    const boxB = b === a ? boxA : (b.el?.getBoundingClientRect() ?? null)
    const slotOffset = (box: DOMRect | null) => {
      if (!box) return [0, 0] as const
      const cx = box.left + box.width / 2
      const cy = box.top + box.height / 2
      return [vw / 2 - cx, clamp(vh / 2 - cy, -vh * 0.75, vh * 0.75)] as const
    }
    const [ax, ay] = slotOffset(boxA)
    const [bx, by] = slotOffset(boxB)
    camera.setViewOffset(vw, vh, lerp(ax, bx, e) * (1 - dive), lerp(ay, by, e) * (1 - dive), vw, vh)
    camera.updateProjectionMatrix()

    // Readability veil: spotlight the slot, dim the rest
    const slotRect = (box: DOMRect | null, out: THREE.Vector4) => {
      if (!box) return out.set(0, 0, 1, 1)
      return out.set(box.left / vw, 1 - box.bottom / vh, box.right / vw, 1 - box.top / vh)
    }
    world.veilRect.lerpVectors(slotRect(boxA, tmp.rectA), slotRect(boxB, tmp.rectB), e)

    for (const k of PARAM_KEYS) world.params[k] = lerp(a.params[k], b.params[k], e)
    if (dive > 0) {
      for (const k of ['avatar', 'stage', 'galaxy', 'rail', 'veilOut'] as const) world.params[k] *= 1 - dive
      // The screen fills the view, then everything fades to black as the case study loads
      world.params.veilBase = Math.max(world.params.veilBase * (1 - dive), THREE.MathUtils.smoothstep(dive, 0.82, 1) * 0.9)
    }

    // The platform teleports between the hero and contact stations while it is powered down
    const hero = S.find((s) => s.def.name === 'hero')
    const contact = S.find((s) => s.def.name === 'contact')
    const towardContact = hero && contact ? sy > (hero.key + contact.key) / 2 : false
    world.avatarAt.copy(towardContact ? CONTACT_POS : HERO_POS)

    // The avatar walks a fixed distance ahead of the station camera (no parallax, intro or compact
    // offsets), so it stands exactly on the hero and contact platforms and walks the rail between them
    const wk = world.walker
    const walkZ = lerp(a.def.camera[2] - (a.def.lead ?? WALK_LEAD), b.def.camera[2] - (b.def.lead ?? WALK_LEAD), e)
    const lastZ = wk.pos.z
    const snap = !animate || !m.walkerReady || world.params.avatar < 0.02
    wk.pos.set(0, 0, snap ? walkZ : THREE.MathUtils.damp(lastZ, walkZ, 5, dt))
    m.walkerReady = true
    const vz = snap || dt <= 0 ? 0 : (wk.pos.z - lastZ) / dt
    wk.speed = animate ? THREE.MathUtils.damp(wk.speed, Math.abs(vz), 6, dt) : 0
    const toCamera = Math.atan2(pos.x - wk.pos.x, pos.z - wk.pos.z)
    // Face the way it's walking; stop and turn to look at you when the scrolling stops
    const desired = wk.speed > 0.35 ? (vz < 0 ? Math.PI : 0) : toCamera
    wk.yaw = snap ? desired : dampAngle(wk.yaw, desired, 7, dt)
    const facing = Math.abs(THREE.MathUtils.euclideanModulo(wk.yaw - toCamera + Math.PI, Math.PI * 2) - Math.PI) < 0.35
    const onPlatform = wk.pos.distanceTo(HERO_POS) < 0.3 || wk.pos.distanceTo(CONTACT_POS) < 0.3
    wk.home = onPlatform && wk.speed < 0.2 && facing
  }, -1)

  return null
}

// Procedural studio reflections (drei's <Environment> would also bundle HDR/EXR loaders we don't use)
function StudioEnvironment() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const env = pmrem.fromScene(room, 0.04).texture
    scene.environment = env
    scene.environmentIntensity = 0.7
    invalidate()
    return () => {
      scene.environment = null
      env.dispose()
      room.dispose()
      pmrem.dispose()
    }
  }, [gl, scene, invalidate])
  return null
}

/** The platform teleports between the hero and contact stations. */
function StationRig({ animate }: { animate: boolean }) {
  const group = useRef<THREE.Group>(null)
  useFrame(() => {
    group.current?.position.copy(world.avatarAt)
  })
  return (
    <group ref={group}>
      <Stage animate={animate} />
    </group>
  )
}

/** The avatar and its key lights, walking the world (see the walker in TimelineDriver). */
function WalkerRig({ animate }: { animate: boolean }) {
  const group = useRef<THREE.Group>(null)
  const body = useRef<THREE.Group>(null)
  const lightTarget = useMemo(() => new THREE.Object3D(), [])
  useFrame(() => {
    group.current?.position.copy(world.walker.pos)
    if (body.current) body.current.rotation.y = world.walker.yaw
  })
  return (
    <group ref={group}>
      <primitive object={lightTarget} position={[0, 1, 0]} />
      <directionalLight position={[2.5, 4, 4]} intensity={1.9} target={lightTarget} />
      {/* Neutral front fill keeps the face readable; colored lights only rim the silhouette */}
      <directionalLight position={[0, 1.8, 6]} intensity={1.0} target={lightTarget} />
      <pointLight position={[-2.4, 2.0, -0.6]} color={ACCENT.cyan} intensity={10} distance={9} />
      <pointLight position={[2.4, 2.4, -1.0]} color={ACCENT.violet} intensity={12} distance={9} />
      <group ref={body}>
        <Suspense fallback={null}>
          <Avatar config={avatar} animate={animate} />
          <ReadySignal />
        </Suspense>
      </group>
    </group>
  )
}

/** Reports loading progress to the boot overlay, and "ready" once the avatar has actually rendered. */
function BootProgress() {
  const { progress } = useProgress()
  useEffect(() => {
    bootStore.set({ progress })
  }, [progress])
  return null
}

function ReadySignal() {
  const frames = useRef(0)
  useFrame(() => {
    // A few frames in, shaders are compiled and the first-frame hitch is behind us
    if (frames.current++ === 3) bootStore.set({ progress: 100, ready: true })
  })
  return null
}

/** The whole home page's 3D world: one fixed canvas behind the content, driven by scroll. */
export default function WorldScene({ active, reducedMotion }: { active: boolean; reducedMotion: boolean }) {
  const container = useRef<HTMLDivElement>(null)
  useScenePointer(container)
  // Upper bound on render resolution; R3F clamps it to the screen's own pixel ratio
  const [maxDpr, setMaxDpr] = useState(1.5)
  const [bloom, setBloom] = useState(true)
  const animate = !reducedMotion
  const router = useRouter()

  // Project links on the home page dive into their hologram screen before the case study opens
  useEffect(() => {
    if (!active) {
      endFlight()
      return
    }
    if (!animate) return
    setFlightNavigator((slug) => router.push(`/projects/${slug}`))
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const link = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!link || (link.target && link.target !== '_self')) return
      const url = new URL(link.href, window.location.href)
      const match = url.origin === window.location.origin && url.pathname.match(/\/projects\/([^/]+)\/?$/)
      if (!match) return
      // Capture phase on window runs before Next's <Link> handler, so it can take over the navigation
      if (startFlight(decodeURIComponent(match[1]))) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('click', onClick, true)
      setFlightNavigator(null)
    }
  }, [active, animate, router])

  return (
    <div
      ref={container}
      aria-hidden="true"
      className="world-layer fixed inset-0 -z-10 transition-opacity duration-700"
      style={{ opacity: active ? 1 : 0 }}
    >
      <Canvas
        // Content sits on top of the canvas, so listen for pointer events on the page itself
        eventSource={document.body}
        eventPrefix="client"
        frameloop={!active ? 'never' : animate ? 'always' : 'demand'}
        dpr={[1, maxDpr]}
        camera={{ position: [0, 1.25, 5.4 + (animate ? INTRO_PULLBACK : 0)], fov: 30, near: 0.1, far: 120 }}
        gl={{
          // The bloom composer antialiases its own render target; a multisampled canvas would be wasted
          antialias: false,
          alpha: false,
          powerPreference: 'high-performance',
          toneMapping: THREE.NeutralToneMapping
        }}
      >
        <color attach="background" args={['#000000']} />
        <PerformanceMonitor
          onDecline={() => {
            // Glow is the first thing to go on slower GPUs
            setBloom(false)
            setMaxDpr(1)
          }}
          onIncline={() => setMaxDpr(1.5)}
        />
        <TimelineDriver animate={animate} active={active} />
        <BootProgress />
        <ambientLight intensity={0.55} />
        <StudioEnvironment />
        <StationRig animate={animate} />
        <WalkerRig animate={animate} />
        <DeepNet animate={animate} />
        <ProjectHolos animate={animate} />
        <SkillGalaxy animate={animate} />
        <Rail animate={animate} />
        <Dust animate={animate} />
        <Veil />
        {bloom ? <Bloom /> : null}
      </Canvas>
    </div>
  )
}
