'use client'

import { PerformanceMonitor, useProgress } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useRouter } from 'next/navigation'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { bootStore, isBootDone } from '@/components/boot/store'
import { sound } from '@/components/sound/engine'
import { avatar } from '@/data/avatar'
import { Avatar } from './Avatar'
import { Bloom } from './Bloom'
import { DeepNet } from './DeepNet'
import { Dust } from './Dust'
import { projectStore } from '@/components/projects/store'
import { projects } from '@/data/projects'
import { endFlight, flightProgress, setFlightNavigator, startFlight } from './flight'
import { scenePointer, useScenePointer } from './pointer'
import { ProjectHolos } from './ProjectHolos'
import { CertCapsule, HoloBench } from './Props'
import { detectQuality } from './quality'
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
/** On a case study the camera backs off a little so the screen reads as a backdrop behind the page */
const CASE_DISTANCE = 3.6
const CASE_PARAMS: Params = { avatar: 0, stage: 0, net: 0.25, galaxy: 0, rail: 0, panels: 1, veilBase: 0.84, veilOut: 0 }
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

function dampAngle(current: number, target: number, lambda: number, dt: number) {
  const diff = THREE.MathUtils.euclideanModulo(target - current + Math.PI, Math.PI * 2) - Math.PI
  return current + diff * (1 - Math.exp(-lambda * dt))
}

/** Scroll position → camera pose, lens shift and scene parameters, every frame. */
function TimelineDriver({ animate, active, route }: { animate: boolean; active: boolean; route: string | null }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const invalidate = useThree((s) => s.invalidate)
  const stations = useRef<MeasuredStation[]>([])
  const tmp = useMemo(
    () => ({
      pos: new THREE.Vector3(),
      target: new THREE.Vector3(),
      prev: new THREE.Vector3(),
      dive: new THREE.Vector3(),
      casePos: new THREE.Vector3(),
      rectA: new THREE.Vector4(),
      rectB: new THREE.Vector4()
    }),
    []
  )
  const motion = useRef({
    intro: animate ? 0 : 1,
    px: 0,
    py: 0,
    ready: false,
    walkerReady: false,
    caseMix: world.caseIndex !== null ? 1 : 0
  })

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
    const onScroll = () => {
      world.lastScrollAt = performance.now()
      invalidate()
    }
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', onScroll)
    }
  }, [active, invalidate, route]) // re-measure when the route swaps the page under the canvas

  useFrame((state, delta) => {
    const S = stations.current
    const m = motion.current
    const onCase = world.caseIndex !== null
    // Arriving from a dive: the camera is already at the screen, so continue from there
    if (onCase && world.flight) {
      m.caseMix = 1
      endFlight()
    }
    if (!S.length && !onCase) return
    const dt = Math.min(delta, 0.05)
    const vw = state.size.width
    const vh = state.size.height
    const sy = window.scrollY
    const compact = vw / vh < 1.15
    world.compact = compact

    // Scroll-driven pose between the two stations around the current scroll position
    let a: MeasuredStation | null = null
    let b: MeasuredStation | null = null
    let e = 0
    const { pos, target } = tmp
    if (S.length) {
      let i = 0
      while (i < S.length - 2 && sy >= S[i + 1].key) i++
      a = S[i]
      b = S[Math.min(i + 1, S.length - 1)]
      const u = b === a ? 0 : clamp((sy - a.key) / (b.key - a.key), 0, 1)
      // Reduced motion: no camera flights, just cut between stations halfway
      e = animate ? smootherstep(u) : u < 0.5 ? 0 : 1

      // Camera pose with an arc between stations
      const camA = (compact && a.def.compactCamera) || a.def.camera
      const camB = (compact && b.def.compactCamera) || b.def.camera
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
    }

    // Case study: park in front of the project's screen; leaving it pulls the camera back out
    m.caseMix = animate ? THREE.MathUtils.damp(m.caseMix, onCase ? 1 : 0, 2.4, dt) : onCase ? 1 : 0
    if (!S.length) m.caseMix = 1
    const cm = smootherstep(m.caseMix)
    world.caseBlend = cm
    if (cm > 0) {
      // Scrolling the case study drifts the camera slowly back and up, so the backdrop still feels alive
      const back = onCase ? clamp(sy / vh, 0, 4) * 0.35 : 0
      tmp.casePos.set(PANELS_POS.x, PANELS_POS.y + 0.05 + back * 0.4, PANELS_POS.z + CASE_DISTANCE + back)
      if (S.length) {
        pos.lerp(tmp.casePos, cm)
        target.lerp(PANELS_POS, cm)
      } else {
        pos.copy(tmp.casePos)
        target.copy(PANELS_POS)
      }
    }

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
    sound.setSpeed(world.speed)
    tmp.prev.copy(pos)
    m.ready = true

    camera.position.copy(pos)
    camera.lookAt(target)

    // Lens shift: project the focal point into the active slot so 3D content sits in the layout.
    // Slot boxes are read live: cheap for two elements, and correct for sticky slots.
    const boxA = a?.el?.getBoundingClientRect() ?? null
    const boxB = b === a ? boxA : (b?.el?.getBoundingClientRect() ?? null)
    const slotOffset = (box: DOMRect | null) => {
      if (!box) return [0, 0] as const
      const cx = box.left + box.width / 2
      const cy = box.top + box.height / 2
      return [vw / 2 - cx, clamp(vh / 2 - cy, -vh * 0.75, vh * 0.75)] as const
    }
    const [ax, ay] = slotOffset(boxA)
    const [bx, by] = slotOffset(boxB)
    const shift = (1 - dive) * (1 - cm)
    camera.setViewOffset(vw, vh, lerp(ax, bx, e) * shift, lerp(ay, by, e) * shift, vw, vh)
    camera.updateProjectionMatrix()

    // Readability veil: spotlight the slot, dim the rest
    const slotRect = (box: DOMRect | null, out: THREE.Vector4) => {
      if (!box) return out.set(0, 0, 1, 1)
      return out.set(box.left / vw, 1 - box.bottom / vh, box.right / vw, 1 - box.top / vh)
    }
    world.veilRect.lerpVectors(slotRect(boxA, tmp.rectA), slotRect(boxB, tmp.rectB), e)

    // Stations whose avatar pose needs room beside the content keep it hidden on portrait layouts
    // Wide-only poses need an xl layout (tested like Tailwind: the canvas is narrower by the scrollbar)
    // and a landscape screen with room beside the content
    const narrow = window.innerWidth < 1280 || vw / vh < 1.4
    // Reduced motion keeps to the hero and Contact appearances (the posed ones need the action clips)
    const pv = (st: MeasuredStation, k: keyof Params) =>
      k === 'avatar' && ((st.def.pose?.wideOnly && narrow) || (!animate && st.def.pose?.at)) ? 0 : st.params[k]
    for (const k of PARAM_KEYS) {
      const scroll = a && b ? lerp(pv(a, k), pv(b, k), e) : CASE_PARAMS[k]
      world.params[k] = lerp(scroll, CASE_PARAMS[k], cm)
    }
    // Case studies: once the dive lands, the screen recedes behind the page (which shows the same
    // screenshot), then fades out as you read on so it never competes with the text
    const read = onCase ? (0.75 + 0.25 * THREE.MathUtils.smoothstep(sy, 0, vh * 0.5)) * cm : 0
    world.caseDim = animate ? THREE.MathUtils.damp(world.caseDim, read, 3, dt) : read
    world.params.veilBase = lerp(world.params.veilBase, 0.95, world.caseDim)
    if (cm > 0) world.veilRect.lerp(tmp.rectA.set(0, 0, 1, 1), cm)
    if (dive > 0) {
      for (const k of ['avatar', 'stage', 'galaxy', 'rail', 'veilOut'] as const) world.params[k] *= 1 - dive
      // The screen fills the view, then everything fades to black as the case study loads
      world.params.veilBase = Math.max(world.params.veilBase * (1 - dive), THREE.MathUtils.smoothstep(dive, 0.82, 1) * 0.9)
    }
    if (!a || !b) return

    // The platform teleports between the hero and contact stations while it is powered down
    const hero = S.find((s) => s.def.name === 'hero')
    const contact = S.find((s) => s.def.name === 'contact')
    const towardContact = hero && contact ? sy > (hero.key + contact.key) / 2 : false
    world.avatarAt.copy(towardContact ? CONTACT_POS : HERO_POS)

    // The avatar walks a fixed distance ahead of the station camera (no parallax, intro or compact
    // offsets), so it stands exactly on the hero and contact platforms and walks the rail between them
    const wk = world.walker
    // Where the avatar stands at a station: its pose spot (when that station's slot is laid out),
    // otherwise on the walking line a fixed distance ahead of the camera
    const posed = (st: MeasuredStation) => (st.slotted && st.def.pose?.at && !(st.def.pose.wideOnly && narrow) ? st.def.pose : null)
    // Poses that can play on this layout (their props only show then)
    world.poses.clear()
    if (animate) for (const st of S) if (posed(st)) world.poses.add(st.def.pose!.mode)
    const spot = (st: MeasuredStation): [number, number] => {
      const p = posed(st)
      if (!p?.at) return [0, st.def.camera[2] - (st.def.lead ?? WALK_LEAD)]
      if (p.screenX === undefined) return p.at
      const halfW = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect * (st.def.camera[2] - p.at[1])
      return [p.screenX * halfW, p.at[1]]
    }
    const [axs, azs] = spot(a)
    const [bxs, bzs] = spot(b)
    const walkX = lerp(axs, bxs, e)
    const walkZ = lerp(azs, bzs, e)
    const lastX = wk.pos.x
    const lastZ = wk.pos.z
    const snap = !animate || !m.walkerReady || world.params.avatar < 0.02
    wk.pos.set(snap ? walkX : THREE.MathUtils.damp(lastX, walkX, 5, dt), 0, snap ? walkZ : THREE.MathUtils.damp(lastZ, walkZ, 5, dt))
    m.walkerReady = true
    const vx = snap || dt <= 0 ? 0 : (wk.pos.x - lastX) / dt
    const vz = snap || dt <= 0 ? 0 : (wk.pos.z - lastZ) / dt
    wk.speed = animate ? THREE.MathUtils.damp(wk.speed, Math.hypot(vx, vz), 6, dt) : 0
    const toCamera = Math.atan2(pos.x - wk.pos.x, pos.z - wk.pos.z)
    // Which station's pose the avatar has arrived at (null while walking between them)
    const near = (st: MeasuredStation) => {
      const [x, z] = spot(st)
      return Math.hypot(wk.pos.x - x, wk.pos.z - z) < 0.35 && (st.slotted || !st.def.slot) ? st : null
    }
    const at = near(a) ?? near(b)
    wk.mode = at && wk.speed < 0.4 && !(at.def.pose?.wideOnly && narrow) ? (at.def.pose?.mode ?? null) : null
    const poseYaw = at?.def.pose?.yaw
    // Face the way it's walking; when the scrolling stops, turn to the pose's facing (or to you)
    const desired = wk.speed > 0.35 ? Math.atan2(vx, vz) : (wk.face ?? poseYaw ?? toCamera)
    wk.yaw = snap ? desired : dampAngle(wk.yaw, desired, 7, dt)
    const facing = Math.abs(THREE.MathUtils.euclideanModulo(wk.yaw - (wk.face ?? toCamera) + Math.PI, Math.PI * 2) - Math.PI) < 0.35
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
function StationRig({ animate, lite }: { animate: boolean; lite: boolean }) {
  const group = useRef<THREE.Group>(null)
  useFrame(() => {
    group.current?.position.copy(world.avatarAt)
  })
  return (
    <group ref={group}>
      <Stage animate={animate} lite={lite} />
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

/** Lite tier: render on demand at a capped rate (scrolling still invalidates extra frames). */
function FrameThrottle({ fps }: { fps: number }) {
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    let raf = 0
    let last = 0
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop)
      if (t - last >= 1000 / fps - 2) {
        last = t
        invalidate()
      }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [fps, invalidate])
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

/** The site's 3D world: one fixed canvas behind the content, driven by scroll (and the route). */
export default function WorldScene({
  active,
  caseSlug,
  reducedMotion
}: {
  active: boolean
  caseSlug: string | null
  reducedMotion: boolean
}) {
  const container = useRef<HTMLDivElement>(null)
  useScenePointer(container)
  const [quality] = useState(detectQuality)
  const lite = quality === 'lite'
  const topDpr = lite ? 1.25 : 1.5
  // Upper bound on render resolution; R3F clamps it to the screen's own pixel ratio
  const [maxDpr, setMaxDpr] = useState(topDpr)
  const [bloom, setBloom] = useState(!lite)
  const animate = !reducedMotion
  const router = useRouter()

  // Case studies keep the world alive, parked in front of that project's screen
  const caseIndex = caseSlug ? projects.findIndex((p) => p.slug === caseSlug) : -1
  useEffect(() => {
    world.caseIndex = caseIndex >= 0 ? caseIndex : null
    if (caseIndex >= 0) projectStore.set({ active: caseIndex, hovered: null })
  }, [caseIndex])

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
        frameloop={!active ? 'never' : animate && !lite ? 'always' : 'demand'}
        dpr={[1, maxDpr]}
        camera={{ position: [0, 1.25, 5.4 + (animate ? INTRO_PULLBACK : 0)], fov: 30, near: 0.1, far: 120 }}
        gl={{
          // With bloom the composer antialiases its own render target, so a multisampled canvas would be
          // wasted; the lite tier has no bloom and needs the canvas to do it
          antialias: lite,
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
          onIncline={() => setMaxDpr(topDpr)}
        />
        {active && animate && lite ? <FrameThrottle fps={30} /> : null}
        <TimelineDriver animate={animate} active={active} route={caseSlug} />
        <BootProgress />
        <ambientLight intensity={0.55} />
        <StudioEnvironment />
        <StationRig animate={animate} lite={lite} />
        <WalkerRig animate={animate} />
        <HoloBench animate={animate} />
        <CertCapsule animate={animate} />
        <DeepNet animate={animate} />
        <ProjectHolos animate={animate} lite={lite} />
        <SkillGalaxy animate={animate} />
        <Rail animate={animate} />
        <Dust animate={animate} lite={lite} />
        <Veil />
        {bloom ? <Bloom /> : null}
      </Canvas>
    </div>
  )
}
