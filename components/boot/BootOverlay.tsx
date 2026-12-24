'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { BOOT_DONE_EVENT, bootStore } from './store'

const MIN_MS = 1700
const MAX_MS = 7000
const EXIT_MS = 900

const LINES: Array<{ at: number; text: string; status?: (p: number) => string }> = [
  { at: 0, text: 'AJAY.SYS // boot sequence' },
  { at: 8, text: '> mounting neural lattice', status: () => 'ok' },
  { at: 22, text: '> streaming avatar mesh', status: (p) => (p >= 100 ? 'ok' : `${Math.floor(p)}%`) },
  { at: 60, text: '> calibrating hologram shaders', status: () => 'ok' },
  { at: 84, text: '> linking agents · ADK · LangGraph · MCP', status: () => 'ok' },
  { at: 100, text: '> forward deployed engineer: ONLINE' }
]

/**
 * First-visit boot sequence for the home page: a terminal readout tied to the 3D scene's real
 * loading progress, then the screen splits open onto the scene. Plays once per session; skipped for
 * reduced motion, without JS/WebGL, or on any key, click or scroll.
 */
export function BootOverlay() {
  const pathname = usePathname()
  const [phase, setPhase] = useState<'boot' | 'exit' | 'gone'>(pathname === '/' ? 'boot' : 'gone')
  const [progress, setProgress] = useState(0)
  const exiting = useRef(false)

  useEffect(() => {
    const html = document.documentElement
    const finish = () => {
      html.dataset.boot = 'done'
      try {
        sessionStorage.setItem('boot', '1')
      } catch {}
      window.dispatchEvent(new Event(BOOT_DONE_EVENT))
    }
    if (html.dataset.boot !== 'on') {
      setPhase('gone')
      return
    }
    if (pathname !== '/') {
      finish()
      setPhase('gone')
      return
    }

    let raf = 0
    let exitTimer = 0
    let shown = 0
    const start = performance.now()
    const exit = () => {
      if (exiting.current) return
      exiting.current = true
      cancelAnimationFrame(raf)
      setProgress(100)
      // The scene's intro starts as the screen splits open
      finish()
      setPhase('exit')
      exitTimer = window.setTimeout(() => setPhase('gone'), EXIT_MS)
    }
    const tick = (now: number) => {
      const { progress: real, ready } = bootStore.get()
      const elapsed = now - start
      // Creep forward while the 3D chunk downloads (it reports nothing until it runs), never past
      // 94% until the scene has actually rendered
      const target = Math.min(ready ? 100 : 94, Math.max(real, Math.min(55, elapsed / 30)))
      shown += (target - shown) * 0.1
      setProgress(shown)
      if ((ready && elapsed > MIN_MS && shown > 99.5) || elapsed > MAX_MS || html.dataset.webgl === 'off') exit()
      else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    const skip = () => exit()
    const events = ['keydown', 'pointerdown', 'wheel', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, skip, { passive: true }))
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(exitTimer)
      events.forEach((e) => window.removeEventListener(e, skip))
    }
  }, [pathname])

  if (phase === 'gone') return null
  const pct = Math.floor(progress)

  return (
    <div className="boot-overlay" data-phase={phase}>
      <div className="boot-half boot-half-top" />
      <div className="boot-half boot-half-bottom" />
      <div className="boot-seam" aria-hidden="true" />
      <div className="boot-panel" role="status" aria-label={`Loading, ${pct}%`}>
        <div className="hud-corners pointer-events-none absolute inset-0" aria-hidden="true" />
        <div aria-hidden="true" className="space-y-1.5 font-mono text-[11px] text-white/70 sm:text-xs">
          {LINES.filter((line) => progress >= line.at).map((line) => (
            <p key={line.text} className="boot-line flex justify-between gap-6">
              <span className={line.at === 0 ? 'text-cyan-300' : line.at === 100 ? 'text-white' : undefined}>
                {line.text}
              </span>
              {line.status ? <span className="text-cyan-200/80">{line.status(progress)}</span> : null}
            </p>
          ))}
        </div>
        <div className="mt-6 flex items-end justify-between gap-4">
          <span aria-hidden="true" className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/35">
            press any key to skip
          </span>
          <span aria-hidden="true" className="gradient-text font-mono text-4xl font-semibold tabular-nums sm:text-5xl">
            {String(pct).padStart(3, '0')}
            <span className="text-lg text-white/40">%</span>
          </span>
        </div>
        <div className="mt-3 h-[3px] overflow-hidden rounded-full bg-white/10" aria-hidden="true">
          <div
            className="h-full origin-left rounded-full bg-gradient-to-r from-cyan-300 via-cyan-200 to-violet-300 shadow-[0_0_12px_rgba(34,211,238,0.9)]"
            style={{ transform: `scaleX(${progress / 100})` }}
          />
        </div>
      </div>
    </div>
  )
}
