'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { Project } from '@/data/projects'
import { cn } from '@/lib/cn'

type Flow = NonNullable<Project['flow']>
type Kind = Flow['lanes'][number]['steps'][number]['kind']

/** How long each kind of step "runs" in the illustrative trace */
const STEP_MS: Record<Kind, number> = { user: 900, llm: 1200, gate: 800, human: 1700, tool: 950, report: 1000 }
const HOLD_MS = 3000

const KIND: Record<Kind, { tag: string; dot: string; ring: string; text: string }> = {
  user: { tag: 'User', dot: 'bg-white', ring: 'border-white/60', text: 'text-white/80' },
  llm: { tag: 'LLM', dot: 'bg-violet-300', ring: 'border-violet-300/70', text: 'text-violet-200' },
  gate: { tag: 'Gate', dot: 'bg-amber-300', ring: 'border-amber-300/70', text: 'text-amber-200' },
  human: { tag: 'Human', dot: 'bg-emerald-300', ring: 'border-emerald-300/70', text: 'text-emerald-200' },
  tool: { tag: 'Function', dot: 'bg-cyan-300', ring: 'border-cyan-300/70', text: 'text-cyan-200' },
  report: { tag: 'Output', dot: 'bg-cyan-100', ring: 'border-cyan-100/70', text: 'text-cyan-100' }
}

const stamp = (ms: number) => `[${(ms / 1000).toFixed(2).padStart(5, '0')}]`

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
 * The agent's graph, replayed as an illustrative run: each node lights up as it executes, packets
 * travel the edges and a trace log prints alongside. Static (fully complete) for reduced motion.
 */
export function AgentFlow({ flow }: { flow: Flow }) {
  const { steps, laneStart, times } = useMemo(() => {
    const steps = flow.lanes.flatMap((lane) => lane.steps)
    const laneStart: number[] = []
    flow.lanes.forEach((lane, i) => laneStart.push(i ? laneStart[i - 1] + flow.lanes[i - 1].steps.length : 0))
    const times: number[] = []
    steps.forEach((step, i) => times.push((times[i - 1] ?? 0) + STEP_MS[step.kind]))
    return { steps, laneStart, times }
  }, [flow])

  const ref = useRef<HTMLDivElement>(null)
  // Index of the running step; everything before it is done. steps.length = run complete.
  const [cursor, setCursor] = useState(steps.length)
  const [cycle, setCycle] = useState(0)
  const [visible, setVisible] = useState(false)
  const [animate, setAnimate] = useState(false)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    setAnimate(true)
    setCursor(-1)
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.35 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!animate || !visible) return
    const done = cursor >= steps.length
    const delay = cursor < 0 ? 500 : done ? HOLD_MS : STEP_MS[steps[cursor].kind]
    const timer = window.setTimeout(() => {
      if (done) {
        setCycle((c) => c + 1)
        setCursor(-1)
      } else setCursor((c) => c + 1)
    }, delay)
    return () => window.clearTimeout(timer)
  }, [animate, visible, cursor, steps])

  const complete = cursor >= steps.length
  const logCount = Math.max(0, Math.min(cursor, steps.length))

  return (
    <div ref={ref} className="glass mt-6 rounded-2xl p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-cyan-300/70">Agent graph</p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">ASK → CONFIRM → EXECUTE, step by step</h2>
        </div>
        <span
          className={cn(
            'inline-flex items-center gap-2 rounded-full px-3 py-1 font-mono text-[10px] uppercase tracking-widest ring-1',
            complete ? 'text-emerald-200 ring-emerald-300/30' : 'text-cyan-200 ring-cyan-300/30'
          )}
        >
          <span className={cn('h-1.5 w-1.5 rounded-full', complete ? 'bg-emerald-300' : 'bg-cyan-300 motion-safe:animate-pulse')} />
          {complete ? 'Complete' : 'Running'}
        </span>
      </div>

      <ol className="mt-6 grid gap-0 lg:grid-cols-4 lg:gap-8">
        {flow.lanes.map((lane, l) => {
          const nextLaneFired = l < flow.lanes.length - 1 && cursor >= laneStart[l + 1]
          return (
            <li key={lane.title} className="relative">
              <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/45">
                {String(l + 1).padStart(2, '0')} · {lane.title}
              </p>
              {lane.note ? <p className="mt-1 text-[11px] text-white/40">{lane.note}</p> : null}
              <div className="mt-3">
                {lane.steps.map((step, s) => {
                  const i = laneStart[l] + s
                  const state = i < cursor ? 'done' : i === cursor ? 'running' : 'idle'
                  const k = KIND[step.kind]
                  return (
                    <div key={step.label}>
                      {s > 0 ? <Connector fired={cursor >= i} cycle={cycle} className="ml-5 h-4 w-px" /> : null}
                      <div
                        className={cn(
                          'relative overflow-hidden rounded-xl border bg-black/40 p-3 transition-[border-color,box-shadow,opacity] duration-300',
                          state === 'running' && cn(k.ring, 'shadow-[0_0_22px_-6px_rgba(34,211,238,0.7)]'),
                          state === 'done' && 'border-white/15',
                          state === 'idle' && 'border-white/[0.07] opacity-60'
                        )}
                      >
                        {state === 'running' ? <span aria-hidden="true" className="flow-scan" /> : null}
                        <div className="relative flex items-center justify-between gap-2">
                          <span className={cn('font-mono text-[10px] uppercase tracking-widest', k.text)}>{k.tag}</span>
                          <span
                            aria-hidden="true"
                            className={cn(
                              'h-2 w-2 rounded-full',
                              state === 'idle' ? 'bg-white/15' : k.dot,
                              state === 'running' && 'motion-safe:animate-ping'
                            )}
                          />
                        </div>
                        <p className={cn('relative mt-1 text-sm font-medium', step.kind === 'tool' && 'font-mono text-[13px]')}>
                          {step.label}
                          {step.kind === 'human' && state !== 'idle' ? (
                            <span className={cn('ml-2 font-mono text-[10px] uppercase', k.text)}>
                              {state === 'running' ? 'awaiting “yes”…' : 'approved ✓'}
                            </span>
                          ) : null}
                        </p>
                        <p className="relative mt-1 text-xs leading-relaxed text-white/55">{step.detail}</p>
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
        <div className="mt-2 h-[17rem] overflow-hidden sm:h-[12.5rem]">
          {steps.slice(0, logCount).map((step, i) => (
            <p key={`${cycle}-${step.label}`} className="flow-log-line whitespace-pre-wrap break-words text-white/70">
              <span className="text-white/35">{stamp(times[i])}</span> {step.log}
            </p>
          ))}
          {!complete ? <span className="inline-block h-3 w-1.5 translate-y-0.5 bg-cyan-300/80 motion-safe:animate-pulse" /> : null}
        </div>
      </div>
    </div>
  )
}
