'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { DISTRICTS, PADS } from './districts'
import { fx } from './director'
import { exitMap, padById, skipCinematic, teleportTo } from './sequences'
import { exploreStore } from './store'

function useExplore() {
  return useSyncExternalStore(exploreStore.subscribe, exploreStore.get, exploreStore.get)
}

/** Full-screen flashes and the warp streak overlay. */
export function FxOverlay() {
  const flash = useRef<HTMLDivElement>(null)
  const warp = useRef<HTMLDivElement>(null)
  useEffect(
    () =>
      fx.subscribe((e) => {
        const el = e.kind === 'flash' ? flash.current : warp.current
        if (!el) return
        if (e.color) el.style.setProperty('--fx', e.color)
        el.style.setProperty('--fx-ms', `${e.ms ?? 600}ms`)
        el.classList.remove('fx-on')
        void el.offsetWidth
        el.classList.add('fx-on')
        // Chromatic kick on the 3D canvas itself during a warp
        if (e.kind === 'warp') {
          const c = document.querySelector('.explore-canvas')
          c?.classList.remove('fx-warp')
          void (c as HTMLElement | null)?.offsetWidth
          c?.classList.add('fx-warp')
        }
      }),
    []
  )
  return (
    <>
      <div ref={flash} aria-hidden="true" className="fx-flash pointer-events-none absolute inset-0 z-30" />
      <div ref={warp} aria-hidden="true" className="fx-warp-lines pointer-events-none absolute inset-0 z-30" />
    </>
  )
}

/** Cinematic bars while the camera is directed, with a skip button. */
export function Letterbox() {
  const { cinematic } = useExplore()
  return (
    <div aria-hidden={!cinematic} className={cn('letterbox pointer-events-none absolute inset-0 z-20', cinematic && 'letterbox-on')}>
      <div className="absolute inset-x-0 top-0 h-[9vh] bg-black" />
      <div className="absolute inset-x-0 bottom-0 h-[9vh] bg-black" />
      {cinematic ? (
        <button
          type="button"
          onClick={skipCinematic}
          className="pointer-events-auto absolute bottom-[calc(9vh+1rem)] right-5 rounded-full border border-white/20 bg-black/50 px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.25em] text-white/70 backdrop-blur hover:text-white"
        >
          Skip ›
        </button>
      ) : null}
    </div>
  )
}

/** Big title card when you arrive in a district. */
export function DistrictTitle() {
  const { zone, ready, cinematic, map } = useExplore()
  const [shown, setShown] = useState<{ id: string; key: number } | null>(null)
  const last = useRef(new Map<string, number>())
  useEffect(() => {
    if (!zone || !ready || cinematic || map || !DISTRICTS[zone]) return
    const now = performance.now()
    const prev = last.current.get(zone) ?? -1e9
    last.current.set(zone, now)
    if (now - prev < 15000) return
    setShown({ id: zone, key: now })
    const t = window.setTimeout(() => setShown(null), 3200)
    return () => window.clearTimeout(t)
  }, [zone, ready, cinematic, map])
  if (!shown) return null
  const d = DISTRICTS[shown.id]
  return (
    <div key={shown.key} className="district-title absolute inset-x-0 top-[27%] flex flex-col items-center text-center" style={{ ['--c' as string]: d.color }} role="status">
      <p className="dt-kicker font-mono text-[11px] uppercase tracking-[0.5em]" style={{ color: d.color }}>
        {d.kicker}
      </p>
      <h2 className="dt-name mt-2 text-4xl font-semibold tracking-tight sm:text-6xl" style={{ textShadow: `0 0 40px ${d.color}` }}>
        {d.name}
      </h2>
      <span className="dt-line mt-4 block h-px w-64 max-w-[70vw]" style={{ background: `linear-gradient(90deg, transparent, ${d.color}, transparent)` }} />
      <p className="dt-sub mt-3 font-mono text-xs uppercase tracking-[0.3em] text-white/70">{d.sub}</p>
    </div>
  )
}

/** Time Tunnel: the year rolls from one gate's role to the next. */
export function YearCounter() {
  const { year } = useExplore()
  const [value, setValue] = useState<number | null>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!year) return
    setVisible(true)
    const start = performance.now()
    const dur = 900
    let raf = requestAnimationFrame(function step(now) {
      const k = Math.min(1, (now - start) / dur)
      const e = 1 - Math.pow(1 - k, 3)
      setValue(Math.round(year.from + (year.to - year.from) * e))
      if (k < 1) raf = requestAnimationFrame(step)
    })
    const hide = window.setTimeout(() => setVisible(false), 2600)
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(hide)
    }
  }, [year])
  if (value === null) return null
  return (
    <div className={cn('year-counter absolute left-5 top-1/2 -translate-y-1/2 transition-opacity duration-700 sm:left-8', visible ? 'opacity-100' : 'opacity-0')} aria-live="polite">
      <p className="font-mono text-[11px] uppercase tracking-[0.5em] text-teal-200/80">Time Tunnel</p>
      <p className="mt-1 font-mono text-6xl font-semibold tabular-nums text-teal-100 sm:text-7xl" style={{ textShadow: '0 0 30px rgba(45,212,191,0.8)' }}>
        {value}
      </p>
    </div>
  )
}

/** Fast-travel menu opened from a teleport pad. */
export function TravelMenu() {
  const { travel } = useExplore()
  useEffect(() => {
    if (!travel) return
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key)
      const options = PADS.filter((p) => p.id !== travel)
      if (n >= 1 && n <= options.length) void teleportTo(options[n - 1])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [travel])
  if (!travel) return null
  const here = padById(travel)
  const options = PADS.filter((p) => p.id !== travel)
  return (
    <div role="dialog" aria-label="Fast travel" className="holo-card pointer-events-auto absolute left-1/2 top-1/2 w-[min(26rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/10 bg-[rgba(4,8,16,0.85)] p-5 backdrop-blur-xl">
      <button type="button" onClick={() => exploreStore.set({ travel: null })} aria-label="Close" className="absolute right-3 top-3 rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-white">
        <X className="h-4 w-4" />
      </button>
      <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-cyan-200/70">Fast travel · from {here ? DISTRICTS[here.district].name : ''}</p>
      <h2 className="mt-2 text-xl font-semibold">Where to?</h2>
      <ul className="mt-4 grid gap-1.5">
        {options.map((p, i) => {
          const d = DISTRICTS[p.district]
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => void teleportTo(p)}
                className="group flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-left transition hover:border-[color:var(--c)] hover:bg-white/[0.06]"
                style={{ ['--c' as string]: d.color }}
              >
                <kbd className="w-5 font-mono text-xs text-white/40 [@media(pointer:coarse)]:hidden">{i + 1}</kbd>
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: d.color, boxShadow: `0 0 10px ${d.color}` }} />
                <span className="flex-1">
                  <span className="block text-sm font-medium">{d.name}</span>
                  <span className="block font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">{d.sub}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Observatory map: instructions and a way back down. */
export function MapBar() {
  const { map } = useExplore()
  if (!map) return null
  return (
    <div className="pointer-events-auto absolute inset-x-0 top-4 flex flex-col items-center gap-3">
      <p className="rounded-full border border-sky-300/30 bg-black/60 px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.3em] text-sky-100 backdrop-blur">
        Observatory · pick a district to travel there
      </p>
      <button type="button" onClick={() => exitMap()} className="rounded-full border border-white/20 bg-black/60 px-4 py-1.5 text-sm text-white/80 backdrop-blur hover:text-white">
        Back to the lookout (Esc)
      </button>
    </div>
  )
}
