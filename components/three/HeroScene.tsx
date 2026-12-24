'use client'

import { PerformanceMonitor, useProgress } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { avatar } from '@/data/avatar'
import { Avatar } from './Avatar'
import { NeuralField } from './NeuralField'
import { scenePointer, useScenePointer } from './pointer'
import { sceneState, useHeroScroll } from './sceneState'
import { Stage } from './Stage'
import { ACCENT } from './textures'

const LOOK_Y = 1.0
const CAMERA_Y = 1.25
const CAMERA_Z = 5.4
const COMPACT_Z = 6.2
const INTRO_PULLBACK = 2.2

const isCompact = (size: { width: number; height: number }) => size.width / size.height < 1.15

function CameraRig({ animate }: { animate: boolean }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const size = useThree((s) => s.size)
  const compact = isCompact(size)
  const distance = compact ? COMPACT_Z : CAMERA_Z
  const rig = useRef({ intro: animate ? 0 : 1, angle: 0, rise: 0, look: new THREE.Vector3(0, LOOK_Y, 0) })

  useLayoutEffect(() => {
    // Lens shift: draw the stage in the right half on wide layouts while it still faces the viewer
    const shift = compact ? 0 : Math.min(size.width * 0.24, 330)
    if (shift) camera.setViewOffset(size.width, size.height, -shift, 0, size.width, size.height)
    else camera.clearViewOffset()
    camera.updateProjectionMatrix()
  }, [camera, size.width, size.height, compact])

  useFrame((_, delta) => {
    const r = rig.current
    if (!animate) {
      camera.position.set(0, CAMERA_Y, distance)
      camera.lookAt(r.look)
      return
    }
    const dt = Math.min(delta, 0.05)
    r.intro = Math.min(1, r.intro + dt * 0.5)
    const eased = 1 - Math.pow(1 - r.intro, 3)
    const out = THREE.MathUtils.smoothstep(sceneState.scroll, 0, 0.9)
    const px = THREE.MathUtils.clamp(scenePointer.x, -1, 1)
    const py = THREE.MathUtils.clamp(scenePointer.y, -1, 1)

    // Pointer parallax while idle; orbit + crane up as the hero scrolls away
    r.angle = THREE.MathUtils.damp(r.angle, px * 0.06 + out * 0.75, 3, dt)
    r.rise = THREE.MathUtils.damp(r.rise, py * 0.12 + out * 1.5, 3, dt)
    const dist = distance + (1 - eased) * INTRO_PULLBACK + out * 0.8
    camera.position.set(Math.sin(r.angle) * dist, CAMERA_Y + r.rise, Math.cos(r.angle) * dist)
    r.look.set(0, LOOK_Y - out * 0.35, 0)
    camera.lookAt(r.look)
  })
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

function LoadingBadge() {
  const { active, progress } = useProgress()
  if (!active) return null
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-8 flex justify-center md:left-[calc(min(24vw,330px)*2)]">
      <div className="rounded-full bg-black/60 px-3 py-1 font-mono text-xs uppercase tracking-widest text-cyan-200/80 ring-1 ring-cyan-300/20">
        Initializing avatar · {Math.round(progress)}%
      </div>
    </div>
  )
}

export default function HeroScene({ active, reducedMotion }: { active: boolean; reducedMotion: boolean }) {
  const container = useRef<HTMLDivElement>(null)
  useScenePointer(container)
  useHeroScroll(container)
  const [dpr, setDpr] = useState(1.5)
  const animate = !reducedMotion

  return (
    <div ref={container} className="absolute inset-0">
      <Canvas
        className="hero-stage-mask"
        frameloop={!animate ? 'demand' : active ? 'always' : 'never'}
        dpr={dpr}
        camera={{ position: [0, CAMERA_Y, CAMERA_Z + (animate ? INTRO_PULLBACK : 0)], fov: 30, near: 0.1, far: 40 }}
        gl={{
          antialias: true,
          alpha: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.NeutralToneMapping
        }}
      >
        <PerformanceMonitor
          onDecline={() => setDpr(1)}
          onIncline={() => setDpr(Math.min(2, window.devicePixelRatio || 1))}
        />

        <ambientLight intensity={0.55} />
        <directionalLight position={[2.5, 4, 4]} intensity={1.9} />
        {/* Neutral front fill keeps the face readable; colored lights only rim the silhouette */}
        <directionalLight position={[0, 1.8, 6]} intensity={1.0} />
        <pointLight position={[-2.4, 2.0, -0.6]} color={ACCENT.cyan} intensity={10} distance={9} />
        <pointLight position={[2.4, 2.4, -1.0]} color={ACCENT.violet} intensity={12} distance={9} />
        <StudioEnvironment />

        <Suspense fallback={null}>
          <Avatar config={avatar} animate={animate} />
        </Suspense>

        <NeuralField animate={animate} />
        <Stage animate={animate} />
        <CameraRig animate={animate} />
      </Canvas>
      <LoadingBadge />
    </div>
  )
}
