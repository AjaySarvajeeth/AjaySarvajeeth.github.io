'use client'

import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { Component, useEffect, useState, type ReactNode } from 'react'
import { NeuralBackground } from '@/components/NeuralBackground'
import { isImmersive } from '@/lib/routes'

// three.js + R3F live in their own chunk, loaded only on pages that show the 3D world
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

/** Project slug when the route is a case study, so the 3D world can stay on its hologram screen. */
function caseSlug(pathname: string) {
  return pathname.match(/^\/projects\/([^/]+)\/?$/)?.[1] ?? null
}

/**
 * Lives in the root layout so the 3D world survives route changes (and stays outside the page
 * transition's transform). Home and case studies: the 3D world. Elsewhere, or without WebGL: 2D network.
 */
export function BackgroundLayer() {
  const pathname = usePathname()
  const slug = caseSlug(pathname)
  const inWorld = pathname === '/' || slug !== null
  const [webgl, setWebgl] = useState<boolean | null>(null)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [mount, setMount] = useState(false)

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

  // The 3D chunk is large: start it right away only when the boot overlay is waiting for it,
  // otherwise once the page is idle so it doesn't compete with the first paint
  useEffect(() => {
    if (!inWorld || mount) return
    if (document.documentElement.dataset.boot === 'on') {
      setMount(true)
      return
    }
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => setMount(true), { timeout: 1200 })
      return () => window.cancelIdleCallback?.(id)
    }
    const t = window.setTimeout(() => setMount(true), 300)
    return () => window.clearTimeout(t)
  }, [inWorld, mount])

  return (
    <>
      {(!inWorld || webgl === false) && !isImmersive(pathname) ? <NeuralBackground /> : null}
      {webgl && mount ? (
        <SceneBoundary
          onError={() => {
            disableWebGL()
            setWebgl(false)
          }}
        >
          <WorldScene active={inWorld} caseSlug={slug} reducedMotion={reducedMotion} />
        </SceneBoundary>
      ) : null}
    </>
  )
}
