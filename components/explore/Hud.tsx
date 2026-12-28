'use client'

import { useProgress } from '@react-three/drei'
import { ArrowLeft, HelpCircle, Trophy, X, Zap } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { profile } from '@/data/profile'
import { skillGroups } from '@/data/skills'
import { SoundToggle } from '@/components/sound/SoundToggle'
import { cn } from '@/lib/cn'
import colliders from './colliders.json'
import { DistrictTitle, FxOverlay, Letterbox, MapBar, TravelMenu, YearCounter } from './HudFx'
import { input } from './input'
import layout from './layout.json'
import { ACHIEVEMENTS, exploreStore, interactableById, live, markHelpSeen } from './store'

function useExplore() {
  return useSyncExternalStore(exploreStore.subscribe, exploreStore.get, exploreStore.get)
}

const glass = 'rounded-2xl border border-white/10 bg-[rgba(4,8,16,0.78)] backdrop-blur-xl'
const chip = 'rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] text-white/75'

// ---------------------------------------------------------------- loader
function Loader({ ready }: { ready: boolean }) {
  const { progress } = useProgress()
  const [gone, setGone] = useState(false)
  useEffect(() => {
    if (!ready) return
    const t = window.setTimeout(() => setGone(true), 900)
    return () => window.clearTimeout(t)
  }, [ready])
  if (gone) return null
  const pct = ready ? 100 : Math.min(99, Math.round(progress))
  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center bg-black transition-opacity duration-700',
        ready && 'opacity-0'
      )}
    >
      <p className="font-mono text-xs uppercase tracking-[0.4em] text-cyan-200/80">Materializing campus</p>
      <div className="mt-5 h-px w-56 overflow-hidden bg-white/10">
        <div className="h-full bg-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.9)] transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-3 font-mono text-[11px] text-white/40">{pct}%</p>
    </div>
  )
}

// ---------------------------------------------------------------- minimap
const MAP_R = 32
const outlinePath = `M${colliders.outline.map(([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}`).join('L')}Z`

function Minimap({ className }: { className?: string }) {
  const me = useRef<SVGGElement>(null)
  const view = useRef<SVGPathElement>(null)
  const { visited } = useExplore()
  useEffect(() => {
    let raf = requestAnimationFrame(function loop() {
      me.current?.setAttribute('transform', `translate(${live.pos.x.toFixed(2)} ${live.pos.z.toFixed(2)}) rotate(${(((Math.PI - live.yaw) * 180) / Math.PI).toFixed(1)})`)
      view.current?.setAttribute('transform', `translate(${live.pos.x.toFixed(2)} ${live.pos.z.toFixed(2)}) rotate(${((-live.camYaw * 180) / Math.PI).toFixed(1)})`)
      raf = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <div className={cn(glass, 'p-2', className)} aria-hidden="true">
      <svg viewBox={`${-MAP_R} ${-MAP_R} ${MAP_R * 2} ${MAP_R * 2}`} className="h-full w-full">
        <path d={outlinePath} fill="rgba(34,211,238,0.06)" stroke="rgba(34,211,238,0.6)" strokeWidth="0.5" />
        <circle r="7" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="0.4" />
        <circle cx={layout.pond.pos[0]} cy={layout.pond.pos[2]} r={layout.pond.radius} fill="rgba(56,189,248,0.35)" />
        {layout.zones.map((z) => (
          <g key={z.id}>
            <circle cx={z.center[0]} cy={z.center[1]} r={z.id === 'plaza' ? 2 : 2.6} fill={z.color} opacity={visited.includes(z.id) ? 0.55 : 0.18} />
            <text x={z.center[0]} y={z.center[1] + 5.2} textAnchor="middle" fontSize="3" fill="rgba(255,255,255,0.55)" fontFamily="var(--font-mono)">
              {z.id === 'plaza' ? '' : z.label.replace(/^The /, '').split(' ')[0]}
            </text>
          </g>
        ))}
        <path ref={view} d="M0,0 L-5,-11 A12,12 0 0 1 5,-11 Z" fill="rgba(165,243,252,0.12)" />
        <g ref={me}>
          <path d="M0,-2.6 L1.8,2 L0,1 L-1.8,2 Z" fill="#a5f3fc" />
        </g>
      </svg>
    </div>
  )
}

// ---------------------------------------------------------------- joystick (touch)
function Joystick() {
  const base = useRef<HTMLDivElement>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const id = useRef<number | null>(null)
  const R = 46
  const update = (e: React.PointerEvent) => {
    const r = base.current!.getBoundingClientRect()
    let x = e.clientX - (r.left + r.width / 2)
    let y = e.clientY - (r.top + r.height / 2)
    const d = Math.hypot(x, y)
    if (d > R) {
      x = (x / d) * R
      y = (y / d) * R
    }
    setKnob({ x, y })
    input.stick.x = x / R
    input.stick.y = -y / R
    input.target = null
  }
  const end = () => {
    id.current = null
    setKnob({ x: 0, y: 0 })
    input.stick.x = 0
    input.stick.y = 0
  }
  return (
    <div
      ref={base}
      className="pointer-events-auto absolute bottom-6 left-6 hidden h-32 w-32 touch-none select-none rounded-full border border-cyan-300/30 bg-black/40 backdrop-blur [@media(pointer:coarse)]:block"
      onPointerDown={(e) => {
        id.current = e.pointerId
        e.currentTarget.setPointerCapture(e.pointerId)
        update(e)
      }}
      onPointerMove={(e) => id.current === e.pointerId && update(e)}
      onPointerUp={end}
      onPointerCancel={end}
      aria-label="Movement joystick"
      role="presentation"
    >
      <div
        className="absolute left-1/2 top-1/2 h-12 w-12 rounded-full bg-cyan-300/25 ring-1 ring-cyan-200/70 shadow-[0_0_18px_rgba(34,211,238,0.5)]"
        style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
      />
    </div>
  )
}

// ---------------------------------------------------------------- cards
function Card({ id, onClose }: { id: string; onClose: () => void }) {
  const it = interactableById.get(id)
  if (!it) return null
  let body: ReactNode = null
  let kicker = ''
  let title = it.label
  if (it.kind === 'skill') {
    const g = skillGroups[it.index]
    kicker = 'Neural Tree · skills'
    title = g.name
    body = (
      <>
        <p className="text-sm text-white/70">{g.blurb}</p>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {g.items.map((s) => (
            <span key={s} className={chip} style={{ borderColor: `${g.color}55` }}>
              {s}
            </span>
          ))}
        </div>
      </>
    )
  } else if (it.kind === 'job') {
    const j = profile.experience[it.index]
    kicker = `${j.company} · ${j.period}`
    title = j.role
    body = (
      <ul className="space-y-2 text-sm leading-relaxed text-white/75">
        {j.highlights.map((h) => (
          <li key={h} className="flex gap-2">
            <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-teal-300" />
            <span>{h}</span>
          </li>
        ))}
      </ul>
    )
  } else if (it.kind === 'cert') {
    const c = profile.certifications[it.index]
    kicker = `The Vault · ${c.issuer}`
    title = c.name
    body = <p className="text-sm text-white/65">Issued by {c.issuer}.</p>
  } else if (it.kind === 'contact') {
    kicker = 'The Portal'
    title = 'Let’s build something'
    body = (
      <div className="grid gap-2 text-sm">
        <a className="rounded-xl border border-pink-300/30 bg-pink-300/10 px-3 py-2 text-pink-100 hover:bg-pink-300/20" href={`mailto:${profile.email}`}>
          {profile.email}
        </a>
        <a className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-white/80 hover:bg-white/10" href={profile.links.linkedin} target="_blank" rel="noreferrer">
          LinkedIn ↗
        </a>
        <a className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-white/80 hover:bg-white/10" href={profile.links.github} target="_blank" rel="noreferrer">
          GitHub ↗
        </a>
      </div>
    )
  } else if (it.kind === 'resume') {
    kicker = 'Resume terminal'
    title = 'Resume'
    body = (
      <div className="grid gap-2 text-sm">
        <a className="rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-3 py-2 text-cyan-100 hover:bg-cyan-300/20" href="/resume.pdf" download>
          Download PDF
        </a>
        <a className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-white/80 hover:bg-white/10" href="/resume.pdf" target="_blank" rel="noreferrer">
          Open in a new tab ↗
        </a>
      </div>
    )
  } else if (it.kind === 'core') {
    kicker = `${profile.role} · ${profile.location}`
    title = profile.name
    body = (
      <>
        <p className="text-sm leading-relaxed text-white/75">{profile.headline}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('agent:open'))}
            className="rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-3 py-2 text-sm text-cyan-100 hover:bg-cyan-300/20"
          >
            Ask my agent
          </button>
          <Link href="/" className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/80 hover:bg-white/10">
            Classic site
          </Link>
        </div>
      </>
    )
  }
  return (
    <div
      role="dialog"
      aria-label={title}
      className={cn(
        glass,
        'holo-card pointer-events-auto absolute inset-x-3 bottom-3 max-h-[60svh] overflow-y-auto p-5 shadow-[0_0_60px_-20px_rgba(34,211,238,0.6)] sm:inset-x-auto sm:bottom-auto sm:right-5 sm:top-20 sm:w-[24rem] sm:max-h-[calc(100svh-7rem)]'
      )}
    >
      <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-white">
        <X className="h-4 w-4" />
      </button>
      <p className="pr-8 font-mono text-[11px] uppercase tracking-[0.25em] text-cyan-200/70">{kicker}</p>
      <h2 className="mt-2 pr-6 text-xl font-semibold text-white">{title}</h2>
      <div className="mt-4">{body}</div>
    </div>
  )
}

// ---------------------------------------------------------------- overlays
function Help({ onClose }: { onClose: () => void }) {
  const rows: Array<[string, string]> = [
    ['W A S D / arrows', 'move'],
    ['Shift', 'run'],
    ['Click the ground', 'walk there'],
    ['Click anything glowing', 'go and open it'],
    ['Move the mouse', 'look around (edges keep turning)'],
    ['Drag · scroll', 'orbit · zoom'],
    ['E / Enter', 'interact'],
    ['Space', 'jump · climb the glowing ledges'],
    ['F', 'wave'],
    ['B', 'hoverboard'],
    ['Teleport pads', 'fast travel between districts'],
    ['H', 'this help']
  ]
  return (
    <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className={cn(glass, 'w-full max-w-md p-6')} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="How to explore">
        <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-cyan-200/70">Welcome to the island</p>
        <h2 className="mt-2 text-2xl font-semibold">Walk through my work</h2>
        <p className="mt-2 text-sm text-white/65">
          Projects glow in the Holo Lab to the north, skills grow on the Neural Tree to the east, and my career runs through the Time Tunnel
          to the west. Certifications sit in the Vault, the Portal is how to reach me, and the Observatory has a map of everything. Follow
          the light trails, or jump between districts on a teleport pad. Six data shards are hidden around the island.
        </p>
        <dl className="mt-5 hidden gap-x-4 gap-y-2 text-sm [grid-template-columns:auto_1fr] [@media(pointer:fine)]:grid">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-mono text-xs text-cyan-100/90">{k}</dt>
              <dd className="text-white/60">{v}</dd>
            </div>
          ))}
        </dl>
        <ul className="mt-5 space-y-1.5 text-sm text-white/65 [@media(pointer:fine)]:hidden">
          <li>• Joystick (bottom left) to move, push it all the way to run</li>
          <li>• Tap the ground to walk there, tap anything glowing to open it</li>
          <li>• Drag to look around, pinch to zoom</li>
          <li>• ⚡ button for the hoverboard, glowing hexagons to teleport</li>
          <li>• ⤒ button to jump, or to climb the lookout&apos;s glowing ledges</li>
        </ul>
        <button
          type="button"
          onClick={onClose}
          className="mt-6 w-full rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-semibold text-black shadow-[0_0_24px_rgba(34,211,238,0.5)] hover:bg-cyan-200"
        >
          Start exploring
        </button>
      </div>
    </div>
  )
}

function Trophies({ onClose }: { onClose: () => void }) {
  const { achievements, shards } = useExplore()
  return (
    <div className={cn(glass, 'pointer-events-auto absolute right-3 top-16 w-[min(22rem,calc(100vw-1.5rem))] p-5')} role="dialog" aria-label="Achievements">
      <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-white">
        <X className="h-4 w-4" />
      </button>
      <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-amber-200/80">
        Achievements · {achievements.length}/{ACHIEVEMENTS.length}
      </p>
      <ul className="mt-4 space-y-3">
        {ACHIEVEMENTS.map((a) => {
          const got = achievements.includes(a.id)
          return (
            <li key={a.id} className={cn('flex gap-3', !got && 'opacity-45')}>
              <span className={cn('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ring-1', got ? 'bg-amber-300/15 text-amber-200 ring-amber-300/50' : 'text-white/40 ring-white/15')}>
                {got ? '★' : '?'}
              </span>
              <span>
                <span className="block text-sm font-medium">{a.title}</span>
                <span className="block text-xs text-white/55">{got ? a.body : 'Locked'}</span>
              </span>
            </li>
          )
        })}
      </ul>
      <p className="mt-4 font-mono text-[11px] text-white/45">
        Data shards: {shards.length}/{layout.shards.length}
      </p>
    </div>
  )
}

function Toast() {
  const { toast } = useExplore()
  const [shown, setShown] = useState<typeof toast>(null)
  useEffect(() => {
    if (!toast) return
    setShown(toast)
    const t = window.setTimeout(() => setShown(null), toast.kind === 'achievement' ? 4200 : 2200)
    return () => window.clearTimeout(t)
  }, [toast])
  if (!shown) return null
  const ach = shown.kind === 'achievement'
  return (
    <div key={shown.key} className="explore-toast absolute left-1/2 top-16 -translate-x-1/2" role="status">
      <div className={cn(glass, 'flex items-center gap-3 px-4 py-2.5', ach && 'border-amber-300/40 shadow-[0_0_40px_-10px_rgba(251,191,36,0.7)]')}>
        <span className={cn('text-lg', ach ? 'text-amber-200' : 'text-cyan-200')}>{ach ? '★' : '◆'}</span>
        <span>
          <span className="block font-mono text-[10px] uppercase tracking-[0.25em] text-white/50">{ach ? 'Achievement unlocked' : 'Found'}</span>
          <span className="block text-sm font-medium">
            {shown.title} <span className="font-normal text-white/60">· {shown.body}</span>
          </span>
        </span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- jump / climb
/** Space hint next to a climbable wall (read from the scene every frame). */
function ClimbPrompt() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    let raf = requestAnimationFrame(function loop() {
      setShow((v) => (v === live.canClimb ? v : live.canClimb))
      raf = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(raf)
  }, [])
  if (!show) return null
  return (
    <p className={cn(glass, 'absolute bottom-40 left-1/2 -translate-x-1/2 px-4 py-2 text-sm [@media(pointer:coarse)]:bottom-60')}>
      <kbd className="mr-2 rounded-md border border-sky-300/40 bg-sky-300/10 px-2 py-0.5 font-mono text-xs text-sky-100 [@media(pointer:coarse)]:hidden">Space</kbd>
      Climb
    </p>
  )
}

/** Touch: jump (and climb) button above the minimap. */
function JumpButton() {
  return (
    <button
      type="button"
      aria-label="Jump or climb"
      onPointerDown={(e) => {
        e.preventDefault()
        input.jump = true
      }}
      className="pointer-events-auto absolute bottom-36 right-8 hidden h-16 w-16 touch-none select-none items-center justify-center rounded-full border border-cyan-300/40 bg-black/50 text-2xl text-cyan-100 backdrop-blur active:scale-95 active:bg-cyan-300/20 [@media(pointer:coarse)]:flex"
    >
      ⤒
    </button>
  )
}

// ---------------------------------------------------------------- HUD
export function Hud({ onOpen }: { onOpen: (id: string) => void }) {
  const s = useExplore()
  const near = s.near ? interactableById.get(s.near) : null
  const zone = layout.zones.find((z) => z.id === s.zone)
  const iconBtn = 'inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 text-white/70 ring-1 ring-white/15 hover:text-white'
  // Cinematics and the overhead map take the whole screen
  const free = !s.cinematic && !s.map

  return (
    <div className="pointer-events-none absolute inset-0 select-none text-white">
      <Loader ready={s.ready} />
      <FxOverlay />
      <Letterbox />
      <MapBar />
      <div className={cn('absolute inset-x-0 top-0 flex items-center justify-between gap-3 p-3 transition-opacity duration-500 sm:p-4', !free && 'pointer-events-none opacity-0')}>
        <Link
          href="/"
          className="pointer-events-auto inline-flex items-center gap-2 rounded-xl bg-black/50 px-3 py-2 text-sm text-white/80 ring-1 ring-white/15 backdrop-blur hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Back to site</span>
        </Link>
        <div className="pointer-events-auto flex items-center gap-2">
          <span className="rounded-xl bg-black/50 px-3 py-2 font-mono text-xs text-cyan-100/90 ring-1 ring-white/15 backdrop-blur" title="Data shards found">
            ◆ {s.shards.length}/{layout.shards.length}
          </span>
          <button
            type="button"
            className={cn(iconBtn, s.board && 'bg-cyan-300/15 text-cyan-100 ring-cyan-300/50')}
            onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB', key: 'b' }))}
            aria-label="Hoverboard"
            aria-pressed={s.board}
            title="Hoverboard (B)"
          >
            <Zap className="h-4 w-4" />
          </button>
          <button type="button" className={iconBtn} onClick={() => exploreStore.set({ trophies: !s.trophies })} aria-label="Achievements" aria-pressed={s.trophies}>
            <Trophy className="h-4 w-4" />
          </button>
          <button type="button" className={iconBtn} onClick={() => exploreStore.set({ help: true })} aria-label="Controls">
            <HelpCircle className="h-4 w-4" />
          </button>
          <SoundToggle />
        </div>
      </div>

      {free ? <DistrictTitle /> : null}
      <YearCounter />
      {zone && zone.id !== 'plaza' && free ? (
        <p key={zone.id} className="explore-zone absolute left-1/2 top-[4.6rem] -translate-x-1/2 font-mono text-xs uppercase tracking-[0.45em]" style={{ color: zone.color }}>
          ◇ {zone.label}
        </p>
      ) : null}

      <Toast />

      {near && !s.card && !s.help && !s.travel && free ? (
        <button
          type="button"
          onClick={() => onOpen(near.id)}
          className={cn(glass, 'pointer-events-auto absolute bottom-24 left-1/2 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 px-4 py-2.5 text-left hover:border-cyan-300/50 [@media(pointer:coarse)]:bottom-44')}
        >
          <kbd className="rounded-md border border-cyan-300/40 bg-cyan-300/10 px-2 py-0.5 font-mono text-xs text-cyan-100 [@media(pointer:coarse)]:hidden">E</kbd>
          <span className="min-w-0">
            <span className="block font-mono text-[10px] uppercase tracking-[0.25em] text-cyan-200/70">{near.verb}</span>
            <span className="block truncate text-sm font-medium">{near.label}</span>
          </span>
        </button>
      ) : null}

      {s.card && free ? <Card key={s.card} id={s.card} onClose={() => exploreStore.set({ card: null })} /> : null}
      {free ? <TravelMenu /> : null}
      {s.trophies ? <Trophies onClose={() => exploreStore.set({ trophies: false })} /> : null}

      {free ? <ClimbPrompt /> : null}
      {free ? (
        <>
          <JumpButton />
          <Minimap className="absolute bottom-4 right-4 h-36 w-36 [@media(pointer:coarse)]:h-28 [@media(pointer:coarse)]:w-28" />
          <Joystick />
        </>
      ) : null}
      {s.help && s.ready && free ? (
        <Help
          onClose={() => {
            markHelpSeen()
            exploreStore.set({ help: false })
          }}
        />
      ) : null}
    </div>
  )
}
