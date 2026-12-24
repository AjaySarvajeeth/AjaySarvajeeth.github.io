'use client'

import { PerformanceMonitor, Sparkles, useProgress } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { avatar } from '@/data/avatar'
import { Avatar } from './Avatar'
import { HoloPanels } from './HoloPanels'
import { NeuralField } from './NeuralField'
import { Pedestal } from './Pedestal'
import { scenePointer, useScenePointer } from './pointer'
import { ACCENT } from './textures'

const LOOK_AT = new THREE.Vector3(0, 1.1, 0)
const CAMERA_Y = 1.3
const CAMERA_Z = 6.4
const COMPACT_Z = 7.0

const isCompact = (size: { width: number; height: number }) => size.width / size.height < 1.15

function CameraRig({ animate }: { animate: boolean }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const size = useThree((s) => s.size)
  const compact = isCompact(size)
  const distance = compact ? COMPACT_Z : CAMERA_Z
  const intro = useRef(animate ? 0 : 1)

  useLayoutEffect(() => {
    // Lens shift: draw the stage in the right half on wide layouts while it still faces the viewer
    const shift = compact ? 0 : Math.min(size.width * 0.24, 330)
    if (shift) camera.setViewOffset(size.width, size.height, -shift, 0, size.width, size.height)
    else camera.clearViewOffset()
    camera.updateProjectionMatrix()
  }, [camera, size.width, size.height, compact])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    if (!animate) {
      camera.position.set(0, CAMERA_Y, distance)
      camera.lookAt(LOOK_AT)
      return
    }
    intro.current = Math.min(1, intro.current + dt * 0.55)
    const eased = 1 - Math.pow(1 - intro.current, 3)
    const px = THREE.MathUtils.clamp(scenePointer.x, -1, 1)
    const py = THREE.MathUtils.clamp(scenePointer.y, -1, 1)
    camera.position.x = THREE.MathUtils.damp(camera.position.x, px * 0.3, 2.5, dt)
    camera.position.y = THREE.MathUtils.damp(camera.position.y, CAMERA_Y + py * 0.12, 2.5, dt)
    camera.position.z = distance + (1 - eased) * 2.2
    camera.lookAt(LOOK_AT)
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
    <div className="pointer-events-none absolute inset-x-0 bottom-8 flex justify-center">
      <div className="rounded-full bg-black/60 px-3 py-1 font-mono text-xs text-white/70 ring-1 ring-white/10">
        Loading avatar… {Math.round(progress)}%
      </div>
    </div>
  )
}

export default function HeroScene({ active, reducedMotion }: { active: boolean; reducedMotion: boolean }) {
  const container = useRef<HTMLDivElement>(null)
  useScenePointer(container)
  const [dpr, setDpr] = useState(1.5)
  const animate = !reducedMotion

  return (
    <div ref={container} className="absolute inset-0">
      <Canvas
        frameloop={!animate ? 'demand' : active ? 'always' : 'never'}
        dpr={dpr}
        camera={{ position: [0, CAMERA_Y, CAMERA_Z + (animate ? 2.2 : 0)], fov: 30, near: 0.1, far: 40 }}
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

        <ambientLight intensity={0.6} />
        <directionalLight position={[2.5, 4, 4]} intensity={2.0} />
        {/* Neutral front fill keeps the face readable; colored lights only rim the silhouette */}
        <directionalLight position={[0, 1.8, 6]} intensity={1.1} />
        <pointLight position={[-2.4, 2.0, -0.6]} color={ACCENT.cyan} intensity={10} distance={9} />
        <pointLight position={[2.4, 2.4, -1.0]} color={ACCENT.violet} intensity={12} distance={9} />

        <StudioEnvironment />

        <Suspense fallback={null}>
          <Avatar config={avatar} animate={animate} />
        </Suspense>

        <NeuralField animate={animate} />
        <HoloPanels animate={animate} />
        <Pedestal animate={animate} />
        {animate ? (
          <Sparkles
            count={40}
            scale={[5, 3, 3]}
            position={[0, 1.4, -0.4]}
            size={1.8}
            speed={0.3}
            opacity={0.5}
            color={ACCENT.cyanSoft}
          />
        ) : null}
        <CameraRig animate={animate} />
      </Canvas>
      <LoadingBadge />
    </div>
  )
}
