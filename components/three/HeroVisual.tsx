'use client'

import dynamic from 'next/dynamic'
import { Component, useEffect, useRef, useState, type ReactNode } from 'react'

function Placeholder() {
  return (
    <div className="absolute inset-0 flex items-end justify-center pb-10" aria-hidden="true">
      <div className="h-24 w-72 rounded-[50%] bg-cyan-400/10 blur-2xl" />
    </div>
  )
}

// three.js + R3F live in their own chunk, loaded after the page is interactive
const HeroScene = dynamic(() => import('./HeroScene'), { ssr: false, loading: Placeholder })

function hasWebGL() {
  try {
    const canvas = document.createElement('canvas')
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'))
  } catch {
    return false
  }
}

class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

/** 3D avatar scene with graceful fallbacks (no WebGL, load errors) and off-screen pausing. */
export function HeroVisual({ fallback }: { fallback: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [mode, setMode] = useState<'pending' | '3d' | 'fallback'>('pending')
  const [reducedMotion, setReducedMotion] = useState(false)
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReducedMotion(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    setMode(hasWebGL() ? '3d' : 'fallback')
    return () => mq.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      rootMargin: '120px'
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div ref={ref} className="relative h-full w-full">
      {mode === 'fallback' ? (
        fallback
      ) : mode === '3d' ? (
        <SceneBoundary fallback={fallback}>
          <HeroScene active={visible} reducedMotion={reducedMotion} />
          {reducedMotion ? null : (
            <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap font-mono text-[11px] text-white/40 md:bottom-10 md:left-[calc(50%+min(24vw,330px))]">
              <span className="[@media(hover:none)]:hidden">move your cursor · click the avatar to wave</span>
              <span className="hidden [@media(hover:none)]:inline">tap the avatar to wave</span>
            </p>
          )}
        </SceneBoundary>
      ) : (
        <Placeholder />
      )}
    </div>
  )
}
