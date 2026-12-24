import { cn } from '@/lib/cn'
import type { ReactNode } from 'react'
import { DecodeText } from '@/components/motion/DecodeText'
import { Reveal } from '@/components/motion/Reveal'

export function Section(props: {
  id?: string
  /** HUD-style index shown above the title, e.g. "02" */
  index?: string
  title: string
  subtitle?: string
  children: ReactNode
  className?: string
}) {
  return (
    <section id={props.id} className={cn('scroll-mt-24 py-16 md:py-24', props.className)}>
      <div className="site-container">
        <div className="mb-10">
          {props.index ? (
            <Reveal variant="fade-up">
              <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-cyan-300/70">
                {props.index} <span className="text-white/25">{'//'}</span> {props.id}
              </p>
            </Reveal>
          ) : null}
          <h2 className="mt-3 text-balance text-3xl font-semibold tracking-tight md:text-4xl 2xl:text-5xl">
            <DecodeText text={props.title} />
          </h2>
          <Reveal variant="line" delay={150}>
            <div className="mt-4 h-px w-28 bg-gradient-to-r from-cyan-400 via-violet-400/60 to-transparent" />
          </Reveal>
          {props.subtitle ? (
            <Reveal variant="fade-up" delay={200}>
              <p className="mt-4 max-w-3xl text-pretty text-sm text-white/70 md:text-base 2xl:max-w-4xl 2xl:text-lg">
                {props.subtitle}
              </p>
            </Reveal>
          ) : null}
        </div>
        {props.children}
      </div>
    </section>
  )
}
