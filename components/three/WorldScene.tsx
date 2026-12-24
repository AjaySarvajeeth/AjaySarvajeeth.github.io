'use client'

import { PerformanceMonitor, useProgress } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { avatar } from '@/data/avatar'
import { Avatar } from './Avatar'
import { DeepNet } from './DeepNet'
import { Dust } from './Dust'
import { scenePointer, useScenePointer } from './pointer'
import { Rail } from './Rail'
import { SkillGalaxy } from './SkillGalaxy'
import { Stage } from './Stage'
import { ACCENT } from './textures'
import { Veil } from './Veil'
import {
  CONTACT_POS,
  HERO_POS,
  measureStations,
  smootherstep,
  world,
  type MeasuredStation,
  type Params
} from './world'

const lerp = THREE.MathUtils.lerp
const clamp = THREE.MathUtils.clamp
const PARAM_KEYS: Array<keyof Params> = ['avatar', 'stage', 'net', 'galaxy', 'rail', 'veilBase', 'veilOut']
const INTRO_PULLBACK = 2.2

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
      rectA: new THREE.Vector4(),
      rectB: new THREE.Vector4()
    }),
    []
  )
  const motion = useRef({ intro: animate ? 0 : 1, px: 0, py: 0, ready: false })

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
      // First visit: ease in from a little further back
      m.intro = Math.min(1, m.intro + dt * 0.5)
      pos.z += (1 - (1 - Math.pow(1 - m.intro, 3))) * INTRO_PULLBACK * clamp(1 - sy / vh, 0, 1)
    }

    if (m.ready && dt > 0) world.velocity.subVectors(pos, tmp.prev).divideScalar(dt)
    else world.velocity.set(0, 0, 0)
    world.speed = animate ? world.velocity.length() : 0
    tmp.prev.copy(pos)
    m.ready = true

    camera.position.copy(pos)
    camera.lookAt(target)

    // Lens shift: project the focal point into the active slot so 3D content sits in the layout
    const slotOffset = (st: MeasuredStation) => {
      if (!st.slot) return [0, 0] as const
      const cx = st.slot.left + st.slot.width / 2
      const cy = st.slot.top + st.slot.height / 2 - sy
      return [vw / 2 - cx, clamp(vh / 2 - cy, -vh * 0.75, vh * 0.75)] as const
    }
    const [ax, ay] = slotOffset(a)
    const [bx, by] = slotOffset(b)
    camera.setViewOffset(vw, vh, lerp(ax, bx, e), lerp(ay, by, e), vw, vh)
    camera.updateProjectionMatrix()

    // Readability veil: spotlight the slot, dim the rest
    const slotRect = (st: MeasuredStation, out: THREE.Vector4) => {
      if (!st.slot) return out.set(0, 0, 1, 1)
      const top = st.slot.top - sy
      return out.set(
        st.slot.left / vw,
        1 - (top + st.slot.height) / vh,
        (st.slot.left + st.slot.width) / vw,
        1 - top / vh
      )
    }
    world.veilRect.lerpVectors(slotRect(a, tmp.rectA), slotRect(b, tmp.rectB), e)

    for (const k of PARAM_KEYS) world.params[k] = lerp(a.def.params[k], b.def.params[k], e)
    world.station = (e < 0.5 ? a : b).def.name

    // The avatar teleports between the hero and contact platforms while it is dissolved
    const hero = S.find((s) => s.def.name === 'hero')
    const contact = S.find((s) => s.def.name === 'contact')
    const towardContact = hero && contact ? sy > (hero.key + contact.key) / 2 : false
    world.avatarAt.copy(towardContact ? CONTACT_POS : HERO_POS)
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

/** Avatar, platform and their lights travel together between the hero and contact stations. */
function StationRig({ animate }: { animate: boolean }) {
  const group = useRef<THREE.Group>(null)
  const lightTarget = useMemo(() => new THREE.Object3D(), [])
  useFrame(() => {
    group.current?.position.copy(world.avatarAt)
  })
  return (
    <group ref={group}>
      <primitive object={lightTarget} position={[0, 1, 0]} />
      <directionalLight position={[2.5, 4, 4]} intensity={1.9} target={lightTarget} />
      {/* Neutral front fill keeps the face readable; colored lights only rim the silhouette */}
      <directionalLight position={[0, 1.8, 6]} intensity={1.0} target={lightTarget} />
      <pointLight position={[-2.4, 2.0, -0.6]} color={ACCENT.cyan} intensity={10} distance={9} />
      <pointLight position={[2.4, 2.4, -1.0]} color={ACCENT.violet} intensity={12} distance={9} />
      <Suspense fallback={null}>
        <Avatar config={avatar} animate={animate} />
      </Suspense>
      <Stage animate={animate} />
    </group>
  )
}

function LoadingBadge() {
  const { active, progress } = useProgress()
  if (!active) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-10 flex justify-center">
      <div className="rounded-full bg-black/60 px-3 py-1 font-mono text-xs uppercase tracking-widest text-cyan-200/80 ring-1 ring-cyan-300/20">
        Initializing avatar · {Math.round(progress)}%
      </div>
    </div>
  )
}

/** The whole home page's 3D world: one fixed canvas behind the content, driven by scroll. */
export default function WorldScene({ active, reducedMotion }: { active: boolean; reducedMotion: boolean }) {
  const container = useRef<HTMLDivElement>(null)
  useScenePointer(container)
  const [dpr, setDpr] = useState(1.5)
  const animate = !reducedMotion

  return (
    <div
      ref={container}
      aria-hidden="true"
      className="fixed inset-0 -z-10 transition-opacity duration-700"
      style={{ opacity: active ? 1 : 0 }}
    >
      <Canvas
        // Content sits on top of the canvas, so listen for pointer events on the page itself
        eventSource={document.body}
        eventPrefix="client"
        frameloop={!active ? 'never' : animate ? 'always' : 'demand'}
        dpr={dpr}
        camera={{ position: [0, 1.25, 5.4 + (animate ? INTRO_PULLBACK : 0)], fov: 30, near: 0.1, far: 120 }}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
          toneMapping: THREE.NeutralToneMapping
        }}
      >
        <color attach="background" args={['#000000']} />
        <PerformanceMonitor
          onDecline={() => setDpr(1)}
          onIncline={() => setDpr(Math.min(1.75, window.devicePixelRatio || 1))}
        />
        <TimelineDriver animate={animate} active={active} />
        <ambientLight intensity={0.55} />
        <StudioEnvironment />
        <StationRig animate={animate} />
        <DeepNet animate={animate} />
        <SkillGalaxy animate={animate} />
        <Rail animate={animate} />
        <Dust animate={animate} />
        <Veil />
      </Canvas>
      <LoadingBadge />
    </div>
  )
}
