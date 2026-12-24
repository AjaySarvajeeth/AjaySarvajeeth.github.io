'use client'

import { Activity, Bot, Braces, BrainCircuit, Cloud, Pin, Sparkles, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useSyncExternalStore, type CSSProperties } from 'react'
import { skillGroups } from '@/data/skills'
import { cn } from '@/lib/cn'
import { skillStore } from './store'

const ICONS: Record<string, LucideIcon> = {
  agents: Bot,
  genai: Sparkles,
  llmops: Activity,
  ml: BrainCircuit,
  cloud: Cloud,
  eng: Braces
}
const TOUR_MS = 3800

/** Accessible skills list that drives (and follows) the 3D skill galaxy. */
export function SkillsPanel() {
  const { active, pinned, hovered } = useSyncExternalStore(skillStore.subscribe, skillStore.get, skillStore.get)
  const root = useRef<HTMLDivElement>(null)

  // Auto-tour through the groups while the panel is on screen, until the visitor picks one
  useEffect(() => {
    const el = root.current
    if (!el || pinned || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timer = 0
    const io = new IntersectionObserver(([entry]) => {
      window.clearInterval(timer)
      if (!entry.isIntersecting) return
      timer = window.setInterval(() => {
        skillStore.set({ active: (skillStore.get().active + 1) % skillGroups.length })
      }, TOUR_MS)
    })
    io.observe(el)
    return () => {
      io.disconnect()
      window.clearInterval(timer)
    }
  }, [pinned, active])

  const select = (i: number) => {
    if (i === active && pinned) skillStore.set({ pinned: false })
    else skillStore.set({ active: i, pinned: true })
  }

  // WAI-ARIA tabs: arrow keys / Home / End move between groups
  const onTabKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const n = skillGroups.length
    const next = { ArrowRight: active + 1, ArrowDown: active + 1, ArrowLeft: active - 1, ArrowUp: active - 1, Home: 0, End: n - 1 }[
      e.key
    ]
    if (next === undefined) return
    e.preventDefault()
    const i = (next + n) % n
    skillStore.set({ active: i, pinned: true })
    document.getElementById(`skills-tab-${skillGroups[i].id}`)?.focus()
  }

  return (
    <div ref={root} className="glass rounded-2xl p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-cyan-300/70">
          Skill galaxy · {skillGroups.reduce((n, g) => n + g.items.length, 0)} nodes
        </p>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1 font-mono text-[10px] uppercase tracking-widest text-white/55 ring-1 ring-white/10">
          {pinned ? (
            <Pin className="h-3 w-3 text-cyan-300" aria-hidden="true" />
          ) : (
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 motion-safe:animate-pulse" aria-hidden="true" />
          )}
          {pinned ? 'Pinned' : 'Auto-tour'}
        </span>
      </div>

      <div role="tablist" aria-label="Skill groups" onKeyDown={onTabKey} className="mt-5 grid grid-cols-2 gap-2">
        {skillGroups.map((g, i) => {
          const Icon = ICONS[g.id] ?? Sparkles
          const selected = i === active
          return (
            <button
              key={g.id}
              type="button"
              role="tab"
              id={`skills-tab-${g.id}`}
              aria-controls={`skills-panel-${g.id}`}
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(i)}
              style={{ '--c': g.color } as CSSProperties}
              className={cn(
                'flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs ring-1 transition duration-300',
                selected
                  ? 'bg-[color-mix(in_srgb,var(--c)_16%,transparent)] text-white ring-[color:var(--c)] shadow-[0_0_20px_-6px_var(--c)]'
                  : 'bg-white/[0.03] text-white/65 ring-white/10 hover:bg-white/[0.07] hover:text-white'
              )}
            >
              <Icon className="h-4 w-4 shrink-0" style={{ color: g.color }} aria-hidden="true" />
              <span className="truncate">{g.name}</span>
            </button>
          )
        })}
      </div>

      {skillGroups.map((g, i) => (
        <div
          key={g.id}
          role="tabpanel"
          id={`skills-panel-${g.id}`}
          aria-labelledby={`skills-tab-${g.id}`}
          hidden={i !== active}
          className="mt-6"
        >
          <div key={i === active ? `on-${active}` : 'off'} className="motion-safe:animate-fade-up">
            <h3 className="text-lg font-semibold tracking-tight" style={{ color: g.color }}>
              {g.name}
            </h3>
            <p className="mt-1 text-sm text-white/65">{g.blurb}</p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {g.items.map((item) => (
                <li
                  key={item}
                  onPointerEnter={() => skillStore.set({ hovered: item })}
                  onPointerLeave={() => skillStore.set({ hovered: null })}
                  style={{ '--c': g.color } as CSSProperties}
                  className={cn(
                    'cursor-default rounded-full px-3 py-1 text-xs ring-1 transition duration-200',
                    hovered === item
                      ? 'bg-[color-mix(in_srgb,var(--c)_22%,transparent)] text-white ring-[color:var(--c)]'
                      : 'bg-white/5 text-white/75 ring-white/10'
                  )}
                >
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ))}

      <p className="mt-6 text-xs text-white/45">
        {pinned
          ? 'Pinned. Click the highlighted group again to resume the tour.'
          : (
            <>
              <span className="webgl-only">Hover a node in the galaxy or pick a group to pin it.</span>
              <span className="webgl-fallback-inline">Pick a group to pin it.</span>
            </>
          )}
      </p>
    </div>
  )
}
