'use client'

import { ArrowUpRight, CornerDownLeft, MapPin, Sparkles, X } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { isImmersive } from '@/lib/routes'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { smoothScrollTo } from '@/components/motion/SmoothScroll'
import { projectStore } from '@/components/projects/store'
import { skillStore } from '@/components/skills/store'
import { sound } from '@/components/sound/engine'
import { sceneState } from '@/components/three/sceneState'
import { profile } from '@/data/profile'
import { projects } from '@/data/projects'
import { skillGroups } from '@/data/skills'
import { cn } from '@/lib/cn'
import { lowerFirst, type Doc, type Target } from './knowledge'
import { MIN_SCORE, mentionedSkills, search } from './retrieve'

const SUGGESTIONS = [
  'What does Ajay do?',
  'Has he built RAG?',
  'Does he know LangGraph?',
  'Show me the fraud project',
  'Which clouds has he shipped on?',
  'How do I reach him?'
]

type Answer = {
  id: number
  question: string
  trace: string[]
  lead: string
  bullets: string[]
  sources: Doc[]
  /** Where "take me there" goes (the top source) */
  go: Doc | null
}

type Turn = Answer & { shown: number; done: boolean }

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Retrieval-only "agent": ranks the portfolio's own data and answers from it, citing its sources. */
function answer(question: string, id: number): Answer {
  const t0 = performance.now()
  const hits = search(question)
  const skills = mentionedSkills(question)
  const ms = Math.max(1, Math.round(performance.now() - t0))

  if (!hits.length || hits[0].score < MIN_SCORE) {
    return {
      id,
      question,
      trace: [`retrieve · 0 matches above threshold · ${ms} ms`, 'compose · nothing to ground an answer on'],
      lead: `I couldn’t find that in Ajay’s portfolio, and I only answer from what’s on this site. Try his projects, skills or experience, or ask him directly at ${profile.email}.`,
      bullets: [],
      sources: [],
      go: null
    }
  }

  let top = hits[0].doc
  let lead = top.lead
  let bullets = top.bullets ?? []
  // A named skill: confirm it from the stack, then back it with the strongest piece of work using it
  if (skills.length) {
    const { group, item } = skills[0]
    const evidence = hits.find((h) => h.doc.target.kind === 'project' || h.doc.target.kind === 'job')?.doc
    const usesIt = evidence && `${evidence.text} ${evidence.lead}`.toLowerCase().includes(item.toLowerCase())
    lead = `Yes. ${item} is part of his ${skillGroups[group].name} stack (${lowerFirst(skillGroups[group].blurb.replace(/\.$/, ''))}).`
    if (usesIt && evidence) {
      top = evidence
      bullets = [`Used in: ${evidence.label}.`, ...(evidence.bullets ?? []).slice(0, 2)]
    } else {
      top = hits.find((h) => h.doc.id === `skills-${skillGroups[group].id}`)?.doc ?? top
      bullets = [`Also in that cluster: ${skillGroups[group].items.filter((x) => x !== item).slice(0, 5).join(', ')}.`]
    }
  }

  const sources = [top, ...hits.map((h) => h.doc).filter((d) => d.id !== top.id && d.id !== 'intro')].slice(0, 3)
  return {
    id,
    question,
    trace: [
      `retrieve · ${hits.length} chunks scored (BM25) · ${ms} ms`,
      `rank · top: ${top.label}${skills.length ? ` · skill: ${skills[0].item}` : ''}`,
      `compose · grounded in ${sources.length} source${sources.length > 1 ? 's' : ''}`
    ],
    lead,
    bullets,
    sources,
    go: top
  }
}

/** Moves the visitor (and the 3D camera, which follows the scroll) to a piece of evidence. */
function useNavigate() {
  const router = useRouter()
  const pathname = usePathname()
  return useCallback(
    (target: Target) => {
      const home = pathname === '/'
      const center = (el: Element | null) => {
        if (!el) return
        const r = el.getBoundingClientRect()
        smoothScrollTo(r.top + window.scrollY + r.height / 2 - window.innerHeight / 2)
      }
      const flash = (el: Element | null) => {
        if (!el) return
        el.removeAttribute('data-agent-hit')
        void (el as HTMLElement).offsetWidth
        el.setAttribute('data-agent-hit', '')
        window.setTimeout(() => el.removeAttribute('data-agent-hit'), 2600)
      }
      if (target.kind === 'project') {
        const index = projects.findIndex((p) => p.slug === target.slug)
        if (!home) return router.push(`/projects/${target.slug}`)
        projectStore.set({ active: index, hovered: index })
        window.setTimeout(() => projectStore.get().hovered === index && projectStore.set({ hovered: null }), 6000)
        // The hologram screens swing this project to the front while the camera arrives
        const slot = document.querySelector('[data-scene-slot="projects"]')
        center(slot && slot.getBoundingClientRect().height > 0 ? slot : document.getElementById(`project-${target.slug}`))
        flash(document.getElementById(`project-${target.slug}`))
        return
      }
      if (target.kind === 'skills') {
        const group = skillGroups[target.group]
        skillStore.set({ active: target.group, pinned: true })
        if (!home) return router.push('/#stack')
        const slot = document.querySelector('[data-scene-slot="skills"]')
        center(slot && slot.getBoundingClientRect().height > 0 ? slot : document.getElementById('stack'))
        flash(document.getElementById(`skills-panel-${group.id}`)?.closest('.glass') ?? null)
        return
      }
      const id = target.kind === 'job' ? `job-${target.index}` : target.id
      if (!home) return router.push(`/#${id}`)
      const el = document.getElementById(id)
      if (!el) return
      smoothScrollTo(el.getBoundingClientRect().top + window.scrollY - 110)
      flash(target.kind === 'job' ? el.querySelector('article') : el.querySelector('.glass') ?? el)
    },
    [pathname, router]
  )
}

/**
 * "Ask my agent": a panel that answers questions about Ajay from the site's own data, shows its
 * retrieval trace and citations, then takes the visitor to the evidence while the 3D world follows.
 */
export function AgentPanel() {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [booted, setBooted] = useState(false)
  const nextId = useRef(1)
  const inputRef = useRef<HTMLInputElement>(null)
  const launcherRef = useRef<HTMLButtonElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const pathname = usePathname()

  // Hide the launcher until the boot overlay has gone
  useEffect(() => {
    const html = document.documentElement
    const sync = () => setBooted(html.dataset.boot !== 'on')
    sync()
    window.addEventListener('boot:done', sync)
    return () => window.removeEventListener('boot:done', sync)
  }, [])

  const show = useCallback(() => {
    setOpen(true)
    sceneState.waveRequestAt = performance.now()
  }, [])

  // ⌘K / Ctrl+K or "/" opens; Escape closes. Other parts of the page can open it too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"]')
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault()
        show()
      } else if (e.key === 'Escape' && open) {
        setOpen(false)
        launcherRef.current?.focus()
      }
    }
    const onOpen = () => show()
    window.addEventListener('keydown', onKey)
    window.addEventListener('agent:open', onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('agent:open', onOpen)
    }
  }, [open, show])

  useEffect(() => {
    if (open) window.setTimeout(() => inputRef.current?.focus(), 60)
  }, [open])

  // Stream the newest answer word by word
  const latest = turns[turns.length - 1]
  useEffect(() => {
    if (!latest || latest.done) return
    const total = latest.trace.length + latest.lead.split(' ').length + latest.bullets.length
    if (latest.shown >= total) {
      setTurns((t) => t.map((x) => (x.id === latest.id ? { ...x, done: true } : x)))
      sound.play('blip')
      // Answer complete: fly to the evidence (on the home page, the 3D camera goes with the scroll)
      if (latest.go && pathname === '/') navigate(latest.go.target)
      return
    }
    const traceStep = latest.shown < latest.trace.length
    const timer = window.setTimeout(
      () => setTurns((t) => t.map((x) => (x.id === latest.id ? { ...x, shown: x.shown + 1 } : x))),
      traceStep ? 260 : 28
    )
    return () => window.clearTimeout(timer)
  }, [latest, navigate, pathname])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [turns])

  const ask = (q: string) => {
    const question = q.trim()
    if (!question) return
    const a = answer(question, nextId.current++)
    const total = a.trace.length + a.lead.split(' ').length + a.bullets.length
    setTurns((t) => [...t.slice(-5), { ...a, shown: reduced() ? total : 0, done: false }])
    setInput('')
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    ask(input)
  }

  return (
    <>
      <button
        ref={launcherRef}
        type="button"
        onClick={() => (open ? setOpen(false) : show())}
        aria-expanded={open}
        aria-controls="agent-panel"
        className={cn(
          'agent-launcher fixed bottom-5 right-5 z-[65] inline-flex items-center gap-2 rounded-full bg-black/70 py-2.5 pl-3 pr-4 text-sm text-white ring-1 ring-cyan-300/40 backdrop-blur transition duration-500 hover:ring-cyan-200/80 hover:shadow-[0_0_28px_-6px_rgba(34,211,238,0.8)]',
          booted ? 'opacity-100' : 'pointer-events-none translate-y-4 opacity-0',
          open && 'max-sm:hidden',
          // explore mode opens the agent from the Neural Core instead
          isImmersive(pathname) && 'hidden'
        )}
      >
        <span className="relative flex h-2 w-2" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-60 motion-safe:animate-ping" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-300" />
        </span>
        Ask my agent
        <kbd className="ml-1 hidden rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/60 sm:inline">⌘K</kbd>
      </button>

      <section
        id="agent-panel"
        role="dialog"
        aria-label={`Ask ${profile.shortName}'s agent`}
        hidden={!open}
        className="agent-panel fixed inset-x-3 bottom-3 z-[70] flex max-h-[78svh] flex-col overflow-hidden rounded-2xl border border-cyan-300/25 bg-[rgba(4,8,16,0.92)] shadow-[0_0_60px_-20px_rgba(34,211,238,0.6)] backdrop-blur-xl sm:inset-x-auto sm:bottom-20 sm:right-5 sm:w-[26rem] sm:max-h-[min(36rem,calc(100svh-7rem))]"
      >
        <div className="hud-corners pointer-events-none absolute inset-0" aria-hidden="true" />
        <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
          <div>
            <p className="flex items-center gap-2 text-sm font-medium">
              <Sparkles className="h-4 w-4 text-cyan-300" aria-hidden="true" /> {profile.shortName}&apos;s agent
            </p>
            <p className="mt-0.5 font-mono text-[10px] uppercase tracking-widest text-white/40">
              retrieval over this portfolio · runs in your browser
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              launcherRef.current?.focus()
            }}
            aria-label="Close"
            className="rounded-lg p-1.5 text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div ref={scrollRef} data-lenis-prevent className="flex-1 space-y-5 overflow-y-auto px-4 py-4" aria-live="polite">
          {!turns.length ? (
            <div>
              <p className="text-sm text-white/70">
                Ask me anything about {profile.shortName}&apos;s work. I answer only from this site, show my sources, and take you
                to the evidence.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => ask(s)}
                    className="rounded-full bg-white/5 px-3 py-1.5 text-xs text-white/75 ring-1 ring-white/10 transition hover:bg-cyan-300/10 hover:text-white hover:ring-cyan-300/40"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {turns.map((t) => {
            const traceShown = Math.min(t.shown, t.trace.length)
            const words = t.lead.split(' ')
            const wordsShown = Math.max(0, Math.min(words.length, t.shown - t.trace.length))
            const bulletsShown = Math.max(0, t.shown - t.trace.length - words.length)
            return (
              <article key={t.id} className="space-y-2">
                <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-cyan-300/10 px-3 py-2 text-sm text-cyan-50 ring-1 ring-cyan-300/20">
                  {t.question}
                </p>
                <div className="space-y-0.5 font-mono text-[10px] text-white/40">
                  {t.trace.slice(0, traceShown).map((line) => (
                    <p key={line} className="flow-log-line">
                      <span className="text-cyan-300/70">›</span> {line}
                    </p>
                  ))}
                </div>
                {wordsShown > 0 ? (
                  <div className="text-sm leading-relaxed text-white/85">
                    <p>
                      {words.slice(0, wordsShown).join(' ')}
                      {!t.done && bulletsShown === 0 ? <span className="ml-0.5 inline-block h-3.5 w-1.5 translate-y-0.5 bg-cyan-300/80" /> : null}
                    </p>
                    {bulletsShown > 0 ? (
                      <ul className="mt-2 space-y-1.5 text-[13px] text-white/70">
                        {t.bullets.slice(0, bulletsShown).map((b) => (
                          <li key={b} className="flow-log-line flex gap-2">
                            <span className="mt-[7px] inline-block h-1 w-1 shrink-0 rounded-full bg-cyan-300/70" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}
                {t.done && t.sources.length ? (
                  <div className="flow-log-line flex flex-wrap items-center gap-1.5 pt-1">
                    {t.sources.map((s, i) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => navigate(s.target)}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] ring-1 transition',
                          i === 0
                            ? 'bg-cyan-300/15 text-cyan-100 ring-cyan-300/40 hover:bg-cyan-300/25'
                            : 'bg-white/5 text-white/65 ring-white/10 hover:bg-white/10 hover:text-white'
                        )}
                      >
                        {i === 0 ? <MapPin className="h-3 w-3" aria-hidden="true" /> : <span className="font-mono text-white/40">[{i + 1}]</span>}
                        {s.label}
                        {i === 0 ? <ArrowUpRight className="h-3 w-3" aria-hidden="true" /> : null}
                      </button>
                    ))}
                  </div>
                ) : null}
                {t.done && !t.sources.length ? (
                  <a
                    href={`mailto:${profile.email}`}
                    className="inline-flex items-center gap-1 rounded-md bg-white/5 px-2 py-1 text-[11px] text-white/70 ring-1 ring-white/10 hover:text-white"
                  >
                    Email {profile.shortName} <ArrowUpRight className="h-3 w-3" />
                  </a>
                ) : null}
              </article>
            )
          })}
        </div>

        <form onSubmit={onSubmit} className="flex items-center gap-2 border-t border-white/10 px-3 py-3">
          <span className="font-mono text-cyan-300" aria-hidden="true">
            ›
          </span>
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g. Has he shipped multi-agent systems?"
            aria-label="Your question"
            maxLength={200}
            className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-white/35 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Ask"
            className="rounded-lg bg-cyan-300 p-1.5 text-black transition hover:bg-cyan-200 disabled:bg-white/10 disabled:text-white/40"
          >
            <CornerDownLeft className="h-4 w-4" />
          </button>
        </form>
      </section>
    </>
  )
}
