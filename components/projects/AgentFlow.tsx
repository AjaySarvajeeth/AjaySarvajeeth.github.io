'use client'

import { Check, Play, RotateCcw, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Project } from '@/data/projects'
import { sound } from '@/components/sound/engine'
import { cn } from '@/lib/cn'

type Flow = NonNullable<Project['flow']>
type Kind = Flow['lanes'][number]['steps'][number]['kind']
type Phase = 'ready' | 'running' | 'await' | 'done' | 'rejected'

/** How long each kind of step "runs" in the illustrative trace */
const STEP_MS: Record<Kind, number> = { user: 900, llm: 1200, gate: 800, human: 900, tool: 950, report: 1000 }
const LINE_MS = 420

const KIND: Record<Kind, { tag: string; dot: string; ring: string; text: string }> = {
  user: { tag: 'User', dot: 'bg-white', ring: 'border-white/60', text: 'text-white/80' },
  llm: { tag: 'LLM', dot: 'bg-violet-300', ring: 'border-violet-300/70', text: 'text-violet-200' },
  gate: { tag: 'Gate', dot: 'bg-amber-300', ring: 'border-amber-300/70', text: 'text-amber-200' },
  human: { tag: 'You', dot: 'bg-emerald-300', ring: 'border-emerald-300/70', text: 'text-emerald-200' },
  tool: { tag: 'Function', dot: 'bg-cyan-300', ring: 'border-cyan-300/70', text: 'text-cyan-200' },
  report: { tag: 'Output', dot: 'bg-cyan-100', ring: 'border-cyan-100/70', text: 'text-cyan-100' }
}

type Line = { t: number; text: string; tone?: 'ok' | 'bad' | 'you' }

const stamp = (ms: number) => `[${(ms / 1000).toFixed(2).padStart(5, '0')}]`
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms))

function Connector({ fired, cycle, horizontal, className }: { fired: boolean; cycle: number; horizontal?: boolean; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('relative block overflow-visible bg-white/10', className)}>
      <span
        className={cn(
          'absolute inset-0 bg-gradient-to-b from-cyan-300 to-violet-300 transition-transform duration-500',
          horizontal ? 'origin-left bg-gradient-to-r' : 'origin-top',
          fired ? 'scale-100' : horizontal ? 'scale-x-0' : 'scale-y-0'
        )}
      />
      {fired ? <span key={cycle} className={horizontal ? 'flow-packet flow-packet-x' : 'flow-packet flow-packet-y'} /> : null}
    </span>
  )
}

/**
 * The agent's graph as an interactive run: nodes light up as they execute, packets travel the edges
 * and a trace prints alongside. At CONFIRM the run waits for the visitor, who plays the human in the
 * loop: approve and it executes, reject and nothing runs. Reduced motion starts from a completed run.
 */
export function AgentFlow({ flow }: { flow: Flow }) {
  const { steps, laneStart, humanIndex } = useMemo(() => {
    const steps = flow.lanes.flatMap((lane) => lane.steps)
    const laneStart: number[] = []
    flow.lanes.forEach((lane, i) => laneStart.push(i ? laneStart[i - 1] + flow.lanes[i - 1].steps.length : 0))
    return { steps, laneStart, humanIndex: steps.findIndex((s) => s.kind === 'human') }
  }, [flow])

  const ref = useRef<HTMLDivElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const run = useRef(0)
  const decision = useRef<((ok: boolean) => void) | null>(null)
  const [scenario, setScenario] = useState(0)
  const [phase, setPhase] = useState<Phase>('done')
  const [cursor, setCursor] = useState(steps.length)
  const [lines, setLines] = useState<Line[]>(() => steps.map((s, i) => ({ t: (i + 1) * 900, text: s.log })))
  const [cycle, setCycle] = useState(0)
  const [interactive, setInteractive] = useState(false)

  const start = useCallback(
    async (which: number) => {
      const id = ++run.current
      const alive = () => run.current === id
      setScenario(which)
      setCycle((c) => c + 1)
      setLines([])
      setPhase('running')
      setCursor(-1)
      const logs = flow.scenarios[which]?.logs ?? {}
      let clock = 0
      const print = async (text: string, tone?: Line['tone']) => {
        await wait(LINE_MS)
        clock += LINE_MS
        if (alive()) setLines((l) => [...l, { t: clock, text, tone }])
      }
      await wait(400)
      for (let i = 0; i < steps.length; i++) {
        if (!alive()) return
        const step = steps[i]
        setCursor(i)
        if (i === humanIndex) {
          // Listen for the decision before the buttons appear, so an instant click is never lost
          const decided = new Promise<boolean>((resolve) => (decision.current = resolve))
          setPhase('await')
          await print(`plan            ${flow.plan}`)
          const ok = await decided
          decision.current = null
          if (!alive()) return
          if (!ok) {
            setPhase('rejected')
            for (const line of flow.rejectLog) await print(line, 'bad')
            return
          }
          setPhase('running')
          await print(step.log, 'you')
          continue
        }
        await wait(STEP_MS[step.kind] - LINE_MS)
        clock += STEP_MS[step.kind] - LINE_MS
        for (const line of logs[step.label] ?? [step.log]) await print(line, step.kind === 'report' ? 'ok' : undefined)
      }
      if (!alive()) return
      setCursor(steps.length)
      setPhase('done')
    },
    [flow, steps, humanIndex]
  )

  // Start the first run when the graph scrolls into view. Reduced motion keeps the completed run on
  // screen (no auto-play), but the visitor can still start one and approve or reject it.
  useEffect(() => {
    setInteractive(true)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    setPhase('ready')
    setCursor(-1)
    setLines([])
    const el = ref.current
    const runs = run
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        io.disconnect()
        start(0)
      },
      { threshold: 0.35 }
    )
    io.observe(el)
    return () => {
      io.disconnect()
      // Invalidate any in-flight run
      runs.current++
    }
  }, [start])

  useEffect(() => {
    const el = logRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lines])

  const decide = (ok: boolean) => {
    if (!decision.current) return
    sound.play(ok ? 'approve' : 'reject')
    decision.current(ok)
  }
  const rejected = phase === 'rejected'
  const status =
    phase === 'await'
      ? { text: 'Awaiting your approval', cls: 'text-emerald-200 ring-emerald-300/40', dot: 'bg-emerald-300 motion-safe:animate-pulse' }
      : phase === 'rejected'
        ? { text: 'Cancelled · nothing ran', cls: 'text-rose-200 ring-rose-300/30', dot: 'bg-rose-300' }
        : phase === 'done'
          ? { text: 'Complete', cls: 'text-emerald-200 ring-emerald-300/30', dot: 'bg-emerald-300' }
          : { text: phase === 'ready' ? 'Ready' : 'Running', cls: 'text-cyan-200 ring-cyan-300/30', dot: 'bg-cyan-300 motion-safe:animate-pulse' }

  return (
    <div ref={ref} className="glass mt-6 rounded-2xl p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-cyan-300/70">Agent graph · you are the human in the loop</p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">ASK → CONFIRM → EXECUTE, step by step</h2>
        </div>
        <span
          role="status"
          className={cn('inline-flex items-center gap-2 rounded-full px-3 py-1 font-mono text-[10px] uppercase tracking-widest ring-1', status.cls)}
        >
          <span className={cn('h-1.5 w-1.5 rounded-full', status.dot)} />
          {status.text}
        </span>
      </div>

      {interactive ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10px] uppercase tracking-widest text-white/40">Try a request</span>
          {flow.scenarios.map((s, i) => (
            <button
              key={s.label}
              type="button"
              onClick={() => start(i)}
              aria-pressed={scenario === i && phase !== 'ready'}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ring-1 transition',
                scenario === i && phase !== 'ready'
                  ? 'bg-cyan-300/10 text-cyan-100 ring-cyan-300/50'
                  : 'bg-white/5 text-white/70 ring-white/10 hover:bg-white/10 hover:text-white'
              )}
            >
              {scenario === i && (phase === 'done' || phase === 'rejected') ? (
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Play className="h-3 w-3" aria-hidden="true" />
              )}
              {s.label}
            </button>
          ))}
        </div>
      ) : null}

      <ol className="mt-6 grid gap-0 lg:grid-cols-4 lg:gap-8">
        {flow.lanes.map((lane, l) => {
          const nextLaneFired = l < flow.lanes.length - 1 && cursor >= laneStart[l + 1] && !(rejected && laneStart[l + 1] > humanIndex)
          const skipped = rejected && laneStart[l] > humanIndex
          return (
            <li key={lane.title} className={cn('relative transition-opacity duration-500', skipped && 'opacity-35')}>
              <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/45">
                {String(l + 1).padStart(2, '0')} · {lane.title}
                {skipped ? <span className="ml-2 text-rose-300/80">skipped</span> : null}
              </p>
              {lane.note ? <p className="mt-1 text-[11px] text-white/40">{lane.note}</p> : null}
              <div className="mt-3">
                {lane.steps.map((step, s) => {
                  const i = laneStart[l] + s
                  const isHuman = i === humanIndex
                  const state =
                    isHuman && rejected ? 'rejected' : i < cursor ? 'done' : i === cursor && !rejected ? 'running' : 'idle'
                  const k = KIND[step.kind]
                  return (
                    <div key={step.label}>
                      {s > 0 ? <Connector fired={cursor >= i && !skipped} cycle={cycle} className="ml-5 h-4 w-px" /> : null}
                      <div
                        className={cn(
                          'relative overflow-hidden rounded-xl border bg-black/40 p-3 transition-[border-color,box-shadow,opacity] duration-300',
                          state === 'running' && cn(k.ring, 'shadow-[0_0_22px_-6px_rgba(34,211,238,0.7)]'),
                          state === 'rejected' && 'border-rose-300/60 shadow-[0_0_22px_-6px_rgba(251,113,133,0.6)]',
                          state === 'done' && 'border-white/15',
                          state === 'idle' && 'border-white/[0.07] opacity-60'
                        )}
                      >
                        {state === 'running' && !(isHuman && phase === 'await') ? <span aria-hidden="true" className="flow-scan" /> : null}
                        <div className="relative flex items-center justify-between gap-2">
                          <span className={cn('font-mono text-[10px] uppercase tracking-widest', k.text)}>{k.tag}</span>
                          <span
                            aria-hidden="true"
                            className={cn(
                              'h-2 w-2 rounded-full',
                              state === 'rejected' ? 'bg-rose-300' : state === 'idle' ? 'bg-white/15' : k.dot,
                              state === 'running' && 'motion-safe:animate-ping'
                            )}
                          />
                        </div>
                        <p className={cn('relative mt-1 text-sm font-medium', step.kind === 'tool' && 'font-mono text-[13px]')}>
                          {step.label}
                          {isHuman && state === 'done' ? <span className={cn('ml-2 font-mono text-[10px] uppercase', k.text)}>approved ✓</span> : null}
                          {state === 'rejected' ? <span className="ml-2 font-mono text-[10px] uppercase text-rose-200">rejected ✕</span> : null}
                        </p>
                        <p className="relative mt-1 text-xs leading-relaxed text-white/55">{step.detail}</p>
                        {isHuman && phase === 'await' ? (
                          <div className="relative mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              data-sound-skip
                              onClick={() => decide(true)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-300 px-3 py-1.5 text-xs font-medium text-black shadow-[0_0_18px_-4px_rgba(110,231,183,0.9)] transition hover:bg-emerald-200"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" /> Approve
                            </button>
                            <button
                              type="button"
                              data-sound-skip
                              onClick={() => decide(false)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-1.5 text-xs text-white/80 ring-1 ring-white/15 transition hover:bg-rose-400/15 hover:text-rose-100 hover:ring-rose-300/40"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" /> Reject
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  )
                })}
              </div>
              {l < flow.lanes.length - 1 ? (
                <>
                  <Connector fired={nextLaneFired} cycle={cycle} className="ml-5 h-6 w-px lg:hidden" />
                  <Connector
                    fired={nextLaneFired}
                    cycle={cycle}
                    horizontal
                    className="absolute -right-8 top-[4.1rem] hidden h-px w-8 lg:block"
                  />
                </>
              ) : null}
            </li>
          )
        })}
      </ol>

      <div className="mt-6 rounded-xl border border-white/10 bg-black/60 p-4 font-mono text-[11px] leading-relaxed sm:text-xs">
        <p className="text-white/35">trace · illustrative run</p>
        <div ref={logRef} data-lenis-prevent className="mt-2 h-[13rem] overflow-y-auto sm:h-[12.5rem]">
          {lines.map((line, i) => (
            <p
              key={`${cycle}-${i}`}
              className={cn(
                'flow-log-line whitespace-pre-wrap break-words',
                line.tone === 'bad' ? 'text-rose-200/90' : line.tone === 'ok' ? 'text-emerald-200/90' : line.tone === 'you' ? 'text-emerald-100' : 'text-white/70'
              )}
            >
              <span className="text-white/35">{stamp(line.t)}</span> {line.text}
            </p>
          ))}
          {phase === 'running' || phase === 'await' ? (
            <span className="inline-block h-3 w-1.5 translate-y-0.5 bg-cyan-300/80 motion-safe:animate-pulse" />
          ) : null}
        </div>
      </div>
    </div>
  )
}
