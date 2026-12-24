'use client'

import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { Component, useEffect, useState, type ReactNode } from 'react'
import { NeuralBackground } from '@/components/NeuralBackground'

// three.js + R3F live in their own chunk, loaded only once the home page is visited
const WorldScene = dynamic(() => import('@/components/three/WorldScene'), { ssr: false })

function hasWebGL() {
  try {
    const canvas = document.createElement('canvas')
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'))
  } catch {
    return false
  }
}

function disableWebGL() {
  document.documentElement.dataset.webgl = 'off'
}

class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.onError()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

/**
 * Lives in the root layout so the 3D world survives route changes (and stays outside the page
 * transition's transform). Home: continuous 3D scene. Elsewhere, or without WebGL: 2D network.
 */
export function BackgroundLayer() {
  const pathname = usePathname()
  const isHome = pathname === '/'
  const [webgl, setWebgl] = useState<boolean | null>(null)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [visitedHome, setVisitedHome] = useState(false)

  useEffect(() => {
    const ok = hasWebGL()
    setWebgl(ok)
    if (!ok) disableWebGL()
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReducedMotion(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    if (isHome) setVisitedHome(true)
  }, [isHome])

  return (
    <>
      {!isHome || webgl === false ? <NeuralBackground /> : null}
      {webgl && visitedHome ? (
        <SceneBoundary
          onError={() => {
            disableWebGL()
            setWebgl(false)
          }}
        >
          <WorldScene active={isHome} reducedMotion={reducedMotion} />
        </SceneBoundary>
      ) : null}
    </>
  )
}
