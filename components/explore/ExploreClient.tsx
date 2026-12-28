'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { Component, useEffect, useState, type ReactNode } from 'react'

// three.js, Rapier (WASM) and the world assets load only when someone enters
const ExploreApp = dynamic(() => import('./ExploreApp'), { ssr: false })

function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function Unsupported({ reason }: { reason: string }) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black p-6 text-center">
      <div className="max-w-sm">
        <p className="font-mono text-xs uppercase tracking-[0.35em] text-cyan-200/70">Explore mode</p>
        <h1 className="mt-3 text-2xl font-semibold">The 3D world can’t run here</h1>
        <p className="mt-3 text-sm text-white/60">{reason}</p>
        <Link href="/" className="mt-6 inline-flex rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-semibold text-black hover:bg-cyan-200">
          Back to the portfolio
        </Link>
      </div>
    </div>
  )
}

export function ExploreClient() {
  const [webgl, setWebgl] = useState<boolean | null>(null)
  useEffect(() => setWebgl(hasWebGL()), [])
  if (webgl === null) return <div className="fixed inset-0 z-40 bg-black" />
  if (!webgl) return <Unsupported reason="This browser or device doesn’t have WebGL enabled. Everything is on the main site too." />
  return (
    <Boundary fallback={<Unsupported reason="Something went wrong starting the 3D renderer. Everything is on the main site too." />}>
      <ExploreApp />
    </Boundary>
  )
}
