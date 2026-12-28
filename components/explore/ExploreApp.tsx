'use client'

import { PerformanceMonitor } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import { useRouter } from 'next/navigation'
import { Suspense, useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import * as THREE from 'three'
import { projects } from '@/data/projects'
import { sound } from '@/components/sound/engine'
import { Bloom } from '@/components/three/Bloom'
import { detectQuality } from '@/components/three/quality'
import { gesture } from './actions'
import { Cubes } from './Cubes'
import { director, resetDirector } from './director'
import { Atmosphere, DirectorTick, DistrictWave, Guides, Pads, Triggers } from './DistrictFx'
import { Grass } from './Grass'
import { HoloLab } from './HoloLab'
import { NeuralTree } from './NeuralTree'
import { MapLabels, Telescope } from './Observatory'
import { Hud } from './Hud'
import { bindKeyboard, input } from './input'
import { CASE_FROM_WORLD_KEY } from './keys'
import { Player } from './Player'
import { diveInto, enterMap, exitMap, flyOutOf, playIntro, portalWarp, shouldPlayIntro, skipCinematic } from './sequences'
import { Sky } from './Sky'
import layout from './layout.json'
import { exploreStore, interactableById } from './store'
import { TimeTunnel } from './TimeTunnel'
import { World } from './World'
import { Zones } from './Zones'

/** Portrait screens get a wider lens so the scenery around the avatar stays in view. */
function ResponsiveLens() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const aspect = useThree((s) => s.size.width / s.size.height)
  useEffect(() => {
    director.baseFov = aspect < 1 ? 64 : 50
    camera.fov = director.baseFov
    camera.updateProjectionMatrix()
  }, [camera, aspect])
  return null
}

function toggleBoard() {
  const s = exploreStore.get()
  if (s.cinematic || s.map) return
  exploreStore.set({ board: !s.board })
  sound.play(s.board ? 'tick' : 'materialize')
  if (!s.board) exploreStore.unlock('rider')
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
  director.reduced = reducedMotion

  const open = useCallback(
    async (id: string) => {
      const it = interactableById.get(id)
      if (!it) return
      // The avatar does something with his hands first: taps the kiosk, casts at a crystal or the portal,
      // opens a capsule, reaches for the telescope or terminal
      const xz = (p: number[]): [number, number] => [p[0], p[2]]
      if (it.kind === 'project') await gesture('Interact', xz(layout.kiosks[it.index].pos))
      else if (it.kind === 'skill') await gesture('Cast', xz(layout.garden.crystals[it.index].pos))
      else if (it.kind === 'cert') await gesture('Open', xz(layout.podiums[it.index].pos))
      else if (it.kind === 'telescope') await gesture('Interact', xz(layout.telescope.pos))
      else if (it.kind === 'resume') await gesture('Interact', xz(layout.terminal.pos))
      else if (it.kind === 'contact') await gesture('Cast', xz(layout.portal.pos))
      if (it.kind === 'project') {
        const slug = projects[it.index].slug
        void diveInto(it.index, () => {
          try {
            sessionStorage.setItem(CASE_FROM_WORLD_KEY, slug)
          } catch {}
          router.push(`/projects/${slug}`)
        })
        return
      }
      if (it.kind === 'contact') {
        void portalWarp()
        return
      }
      if (it.kind === 'telescope') {
        void enterMap()
        return
      }
      if (it.kind === 'pad') {
        sound.play('blip')
        exploreStore.set({ travel: id, card: null })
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
        if (s.cinematic) skipCinematic()
        else if (s.map) exitMap()
        else if (s.travel) exploreStore.set({ travel: null })
        else exploreStore.set(s.help || s.trophies ? { help: false, trophies: false } : { card: null })
      },
      onBoard: () => toggleBoard(),
      onAny: () => {
        if (exploreStore.get().cinematic) skipCinematic()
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
      resetDirector()
      document.documentElement.style.overflow = prevOverflow
      document.body.style.cursor = ''
      input.target = null
      exploreStore.set({ ready: false, near: null, card: null, zone: null, cinematic: false, travel: null, map: false, year: null })
    }
  }, [])

  // Once the world is up: fly back out of the screen we dived into, or play the arrival shot
  const ready = useSyncExternalStore(exploreStore.subscribe, () => exploreStore.get().ready, () => false)
  useEffect(() => {
    if (!ready) return
    if (director.returnKiosk !== null) {
      const k = director.returnKiosk
      director.returnKiosk = null
      if (!reducedMotion) void flyOutOf(k)
    } else if (shouldPlayIntro()) void playIntro()
  }, [ready, reducedMotion])

  return (
    <div className="fixed inset-0 z-40 bg-black" data-lenis-prevent>
      <Canvas
        dpr={[1, maxDpr]}
        camera={{ fov: 50, near: 0.1, far: 420, position: [0, 4, 18] }}
        gl={{ antialias: lite, alpha: false, powerPreference: 'high-performance', toneMapping: THREE.NeutralToneMapping }}
        className="explore-canvas touch-none"
      >
        <color attach="background" args={['#000000']} />
        <ResponsiveLens />
        <DirectorTick />
        <Atmosphere />
        <DistrictWave />
        <Triggers />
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
          <HoloLab />
          <NeuralTree />
          <TimeTunnel />
          <Telescope />
          <Pads onOpen={open} />
          <Guides />
          <MapLabels />
          <Sky lite={lite} />
        </Suspense>
        {bloom ? <Bloom strength={0.42} radius={0.32} threshold={1} /> : null}
      </Canvas>
      <Hud onOpen={open} />
    </div>
  )
}
