'use client'

import { PerformanceMonitor } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import { useRouter } from 'next/navigation'
import { Suspense, useCallback, useEffect, useState } from 'react'
import * as THREE from 'three'
import { projects } from '@/data/projects'
import { sound } from '@/components/sound/engine'
import { Bloom } from '@/components/three/Bloom'
import { detectQuality } from '@/components/three/quality'
import { Cubes } from './Cubes'
import { Grass } from './Grass'
import { Hud } from './Hud'
import { bindKeyboard, input } from './input'
import { CASE_FROM_WORLD_KEY } from './keys'
import { Player, saveReturnPose } from './Player'
import { Sky } from './Sky'
import { exploreStore, interactableById } from './store'
import { World } from './World'
import { Zones } from './Zones'

/** Portrait screens get a wider lens so the scenery around the avatar stays in view. */
function ResponsiveLens() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const aspect = useThree((s) => s.size.width / s.size.height)
  useEffect(() => {
    camera.fov = aspect < 1 ? 64 : 50
    camera.updateProjectionMatrix()
  }, [camera, aspect])
  return null
}

/** Explore mode: a walkable island where the portfolio lives in the scenery. */
export default function ExploreApp() {
  const router = useRouter()
  const [quality] = useState(detectQuality)
  const lite = quality === 'lite'
  const topDpr = lite ? 1.25 : 1.5
  const [maxDpr, setMaxDpr] = useState(topDpr)
  const [bloom, setBloom] = useState(!lite)
  const [reducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  const open = useCallback(
    (id: string) => {
      const it = interactableById.get(id)
      if (!it) return
      if (it.kind === 'project') {
        const slug = projects[it.index].slug
        saveReturnPose()
        try {
          sessionStorage.setItem(CASE_FROM_WORLD_KEY, slug)
        } catch {}
        sound.play('whoosh')
        router.push(`/projects/${slug}`)
        return
      }
      if (it.kind === 'job') exploreStore.markRead(it.index)
      if (it.kind === 'core') input.wave = true
      sound.play('blip')
      exploreStore.set({ card: id, help: false, trophies: false })
    },
    [router]
  )

  useEffect(() => {
    exploreStore.restore()
    try {
      sessionStorage.removeItem(CASE_FROM_WORLD_KEY)
    } catch {}
    const unbind = bindKeyboard({
      onEscape: () => {
        const s = exploreStore.get()
        exploreStore.set(s.help || s.trophies ? { help: false, trophies: false } : { card: null })
      },
      onHelp: () => exploreStore.set({ help: !exploreStore.get().help }),
      onHologram: () => {
        const s = exploreStore.get()
        if (!s.achievements.includes('collector')) return
        exploreStore.set({ hologram: !s.hologram })
        sound.play('materialize')
      }
    })
    const prevOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      unbind()
      document.documentElement.style.overflow = prevOverflow
      document.body.style.cursor = ''
      input.target = null
      exploreStore.set({ ready: false, near: null, card: null, zone: null })
    }
  }, [])

  return (
    <div className="fixed inset-0 z-40 bg-black" data-lenis-prevent>
      <Canvas
        dpr={[1, maxDpr]}
        camera={{ fov: 50, near: 0.1, far: 420, position: [0, 4, 18] }}
        gl={{ antialias: lite, alpha: false, powerPreference: 'high-performance', toneMapping: THREE.NeutralToneMapping }}
        className="touch-none"
      >
        <color attach="background" args={['#000000']} />
        <ResponsiveLens />
        <fog attach="fog" args={['#0b0918', 45, 165]} />
        <PerformanceMonitor
          onDecline={() => {
            setBloom(false)
            setMaxDpr(1)
          }}
          onIncline={() => setMaxDpr(topDpr)}
        />
        <Suspense fallback={null}>
          <Physics gravity={[0, -20, 0]}>
            <World />
            <Player reducedMotion={reducedMotion} onOpen={open} />
            <Cubes />
          </Physics>
          <Grass count={lite ? 10000 : 30000} />
          <Zones lite={lite} onOpen={open} />
          <Sky lite={lite} />
        </Suspense>
        {bloom ? <Bloom strength={0.42} radius={0.32} threshold={1} /> : null}
      </Canvas>
      <Hud onOpen={open} />
    </div>
  )
}
