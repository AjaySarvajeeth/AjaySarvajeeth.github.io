import Link from 'next/link'
import { Section } from '@/components/Section'
import { ProjectCard } from '@/components/ProjectCard'
import { TechOrbit } from '@/components/TechOrbit'
import { Footer } from '@/components/Footer'
import { CopyButton } from '@/components/CopyButton'
import { HeroVisual } from '@/components/three/HeroVisual'
import { DecodeText } from '@/components/motion/DecodeText'
import { Reveal } from '@/components/motion/Reveal'
import { TiltCard } from '@/components/motion/TiltCard'
import { profile } from '@/data/profile'
import { projects } from '@/data/projects'
import { ArrowDown, ArrowUpRight, Github, Linkedin, Mail } from 'lucide-react'

function HeroFallback() {
  const initials = profile.name
    .split(' ')
    .map((part) => part[0])
    .join('')
  return (
    <div className="flex h-full items-center justify-center md:justify-end md:pr-[12%]" aria-hidden="true">
      <div className="relative h-64 w-64 rounded-full bg-gradient-to-br from-cyan-400/20 via-transparent to-violet-400/20 ring-1 ring-white/10">
        <div className="absolute inset-6 rounded-full ring-1 ring-cyan-300/20" />
        <div className="absolute inset-0 flex items-center justify-center font-mono text-5xl text-white/80">
          {initials}
        </div>
      </div>
    </div>
  )
}

function SignatureWork() {
  return (
    <div className="relative h-full overflow-hidden rounded-2xl border border-white/10 bg-white/5 p-6">
      <div className="pointer-events-none absolute inset-0 opacity-70">
        <div className="absolute -left-24 -top-24 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -bottom-24 -right-24 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
      </div>

      <p className="relative text-xs font-medium uppercase tracking-widest text-white/60">
        Signature work
      </p>
      <h3 className="relative mt-2 text-lg font-semibold tracking-tight">
        AI systems I’ve built
      </h3>

      <div className="relative mt-4 space-y-3">
        {[
          {
            title: 'Azure VM Disk Automation',
            desc: 'Deterministic agent workflow (ASK → CONFIRM → EXECUTE) with step-by-step status updates.',
            href: '/projects/azure-disk-resize-agent'
          },
          {
            title: 'Credit Card Fraud Detection',
            desc: 'Recall-optimized XGBoost + SHAP explainability, packaged for batch + single inference.',
            href: '/projects/fraud-detection-xgboost'
          },
          {
            title: 'Offline RAG Chatbot',
            desc: 'Local embeddings + FAISS retrieval + offline LLM for secure document Q&A.',
            href: '/projects/offline-rag-llama'
          }
        ].map((s) => (
          <Link
            key={s.title}
            href={s.href}
            className="block rounded-xl border border-white/10 bg-black/30 p-4 transition hover:bg-black/40"
          >
            <p className="text-sm font-medium text-white/85">{s.title}</p>
            <p className="mt-1 text-sm text-white/65">{s.desc}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}

function WhatICanHelpWith() {
  return (
    <div className="relative h-full overflow-hidden rounded-2xl border border-white/10 bg-white/5 p-6">
      <div className="pointer-events-none absolute inset-0 opacity-70">
        <div className="absolute -left-24 -top-24 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -bottom-24 -right-24 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
      </div>

      <p className="relative text-xs font-medium uppercase tracking-widest text-white/60">
        What I bring
      </p>
      <h3 className="relative mt-2 text-lg font-semibold tracking-tight">
        Production-first ML engineering
      </h3>

      <ul className="relative mt-4 space-y-2 text-sm text-white/70">
        {[
          'Evaluation as a habit: define success metrics early (especially under class imbalance).',
          'Guardrails & observability: logs, audit trails, and failure-aware workflows.',
          'Cost + governance: offline-first GenAI when privacy/cost matters.',
          'Ship-ready packaging: repeatable inference with versioned features and artifacts.'
        ].map((t) => (
          <li key={t} className="flex gap-2">
            <span className="mt-1 inline-block h-2 w-2 rounded-full bg-white/40" />
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function Home() {
  return (
    <main className="overflow-x-clip">
      {/* HERO */}
      <section className="relative isolate overflow-hidden">
        <div className="pointer-events-none mx-auto grid w-full max-w-6xl px-6 md:min-h-[calc(100svh-4.5rem)] md:grid-cols-2 md:items-center">
          {/* The grid overlays the full-bleed canvas on desktop; only the text column takes pointer events */}
          <div className="pointer-events-auto relative z-10 pt-12 md:py-20">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/5 px-4 py-2 text-xs text-white/70 ring-1 ring-white/10 backdrop-blur motion-safe:animate-fade-up">
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-400" />
              </span>
              <span className="font-mono">{profile.role}</span>
              <span className="text-white/40">•</span>
              <span>{profile.location}</span>
            </p>

            <h1
              className="mt-5 text-balance text-4xl font-semibold tracking-tight motion-safe:animate-fade-up md:text-6xl"
              style={{ animationDelay: '80ms' }}
            >
              <span className="block text-lg font-medium text-white/55 md:text-xl">Hi, I&apos;m</span>
              <DecodeText text={profile.name} delay={350} className="gradient-text" />
            </h1>
            <p
              className="mt-5 max-w-xl text-pretty text-base text-white/70 motion-safe:animate-fade-up md:text-lg"
              style={{ animationDelay: '160ms' }}
            >
              {profile.headline}
            </p>

            <div
              className="mt-8 flex flex-wrap items-center gap-3 motion-safe:animate-fade-up"
              style={{ animationDelay: '240ms' }}
            >
              <a
                href="#projects"
                className="group/btn relative inline-flex items-center gap-2 overflow-hidden rounded-xl bg-white px-4 py-2 text-sm font-medium text-black shadow-[0_0_24px_-6px_rgba(34,211,238,0.6)] transition hover:shadow-[0_0_34px_-4px_rgba(34,211,238,0.85)]"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-cyan-200/80 to-transparent transition-transform duration-700 group-hover/btn:translate-x-[320%]"
                />
                <span className="relative">View projects</span> <ArrowDown className="relative h-4 w-4" />
              </a>
              <a
                href={profile.links.github}
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-sm text-white ring-1 ring-white/15 backdrop-blur transition hover:bg-white/15"
              >
                <Github className="h-4 w-4" /> GitHub <ArrowUpRight className="h-4 w-4" />
              </a>
              <a
                href={profile.links.linkedin}
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-sm text-white ring-1 ring-white/15 backdrop-blur transition hover:bg-white/15"
              >
                <Linkedin className="h-4 w-4" /> LinkedIn <ArrowUpRight className="h-4 w-4" />
              </a>
              <a
                href={`mailto:${profile.email}`}
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-sm text-white ring-1 ring-white/15 backdrop-blur transition hover:bg-white/15"
              >
                <Mail className="h-4 w-4" /> Email
              </a>
            </div>

            <div
              className="mt-10 grid grid-cols-3 gap-2 motion-safe:animate-fade-up sm:gap-3"
              style={{ animationDelay: '320ms' }}
            >
              {profile.stats.map((s) => (
                <div
                  key={s.label}
                  className="rounded-2xl border border-white/10 bg-black/40 p-3 backdrop-blur sm:p-5"
                >
                  <p className="text-[11px] text-white/60 sm:text-xs">{s.label}</p>
                  <p className="mt-1 text-sm font-semibold tracking-tight sm:text-2xl">{s.value}</p>
                  <p className="mt-1 hidden text-xs text-white/55 sm:block">{s.note}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 3D stage: stacked under the text on mobile, full-bleed behind it on desktop */}
        <div className="relative h-[520px] sm:h-[600px] md:absolute md:inset-0 md:-z-10 md:h-auto">
          <HeroVisual fallback={<HeroFallback />} />
        </div>

        <a
          href="#about"
          className="absolute bottom-6 left-[max(1.5rem,calc(50%-34.5rem))] hidden items-center gap-3 font-mono text-[10px] uppercase tracking-[0.35em] text-white/40 transition hover:text-cyan-200 md:flex"
        >
          <span className="relative h-8 w-px overflow-hidden bg-white/15" aria-hidden="true">
            <span className="scroll-cue-dot absolute left-0 top-0 h-2 w-px bg-cyan-300" />
          </span>
          Scroll
        </a>
      </section>

      {/* ABOUT */}
      <Section
        id="about"
        index="01"
        title="About"
        subtitle="A quick look at the systems I’ve built and how I approach production ML."
      >
        <div className="grid gap-5 md:grid-cols-2">
          <Reveal variant="slide-right">
            <SignatureWork />
          </Reveal>
          <Reveal variant="slide-left" delay={120}>
            <div className="flex h-full flex-col rounded-2xl border border-white/10 bg-white/5 p-6">
              <p className="text-xs font-medium uppercase tracking-widest text-white/60">
                What I optimize for
              </p>
              <ul className="mt-3 space-y-2 text-sm text-white/70">
                {[
                  'Measurable impact (time saved, risk reduced, accuracy improved)',
                  'Cost-aware architectures (offline/local RAG when it makes sense)',
                  'Production reliability (guardrails, logs, monitoring)'
                ].map((t) => (
                  <li key={t} className="flex gap-2">
                    <span className="mt-1 inline-block h-2 w-2 rounded-full bg-cyan-300/50" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex flex-wrap gap-3 md:mt-auto md:pt-6">
                <a
                  href="#projects"
                  className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/15 transition hover:bg-white/15"
                >
                  Explore projects <ArrowDown className="h-4 w-4" />
                </a>
                <a
                  href="/resume.pdf"
                  className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/15 transition hover:bg-white/15"
                >
                  Resume <ArrowUpRight className="h-4 w-4" />
                </a>
              </div>
            </div>
          </Reveal>
        </div>
      </Section>

      {/* PROJECTS */}
      <Section
        id="projects"
        index="02"
        title="Projects"
        subtitle="AI/ML systems, agentic automation, and data products — with emphasis on real-world constraints (cost, observability, reliability)."
      >
        <div className="grid gap-5 md:grid-cols-2">
          {projects.map((p, i) => (
            <Reveal key={p.slug} variant="scan" delay={(i % 2) * 140} className="rounded-2xl">
              <TiltCard className="h-full">
                <ProjectCard project={p} />
              </TiltCard>
            </Reveal>
          ))}
        </div>
      </Section>

      {/* STACK */}
      <Section
        id="stack"
        index="03"
        title="AI stack"
        subtitle="A curated set of tools I use most often — plus the surrounding engineering to make them reliable in production."
      >
        <Reveal variant="blur-in">
          <TechOrbit />
        </Reveal>
      </Section>

      {/* CERTIFICATIONS */}
      <Section
        id="certifications"
        index="04"
        title="Certifications"
        subtitle="Signal of breadth across cloud + analytics — useful when designing end-to-end systems."
      >
        <div className="grid gap-4 md:grid-cols-2">
          {profile.certifications.map((c, i) => (
            <Reveal key={c} variant="wipe" delay={i * 110}>
              <div className="relative h-full overflow-hidden rounded-2xl border border-white/10 bg-white/5 p-5 transition hover:border-cyan-300/30 hover:bg-white/[0.07]">
                <span
                  aria-hidden="true"
                  className="absolute inset-y-4 left-0 w-px bg-gradient-to-b from-transparent via-cyan-300/80 to-transparent"
                />
                <p className="font-mono text-sm text-white/80">{c}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </Section>

      {/* CONTACT */}
      <Section
        id="contact"
        index="05"
        title="Contact"
        subtitle="If you want to talk ML/LLMs, productionizing models, or building agentic workflows — I’m happy to connect."
      >
        <div className="grid gap-6 md:grid-cols-2">
          <Reveal variant="slide-right">
            <div className="h-full rounded-2xl border border-white/10 bg-white/5 p-6">
              <p className="text-sm text-white/70">
                Email me at{' '}
                <a className="text-white hover:underline" href={`mailto:${profile.email}`}>
                  {profile.email}
                </a>
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <CopyButton value={profile.email} />
                <a
                  href={profile.links.github}
                  className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/15 transition hover:bg-white/15"
                >
                  <Github className="h-4 w-4" /> GitHub
                </a>
                <a
                  href={profile.links.linkedin}
                  className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/15 transition hover:bg-white/15"
                >
                  <Linkedin className="h-4 w-4" /> LinkedIn
                </a>
                <a
                  href="/resume.pdf"
                  className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/15 transition hover:bg-white/15"
                >
                  Resume <ArrowUpRight className="h-4 w-4" />
                </a>
              </div>

              <div className="mt-6 rounded-xl border border-white/10 bg-black/30 p-4 text-xs text-white/60">
                <p className="font-mono">Prefer a quick summary?</p>
                <p className="mt-2">
                  I build ML & LLM systems end-to-end (data → model → deployment), with strong focus on
                  reliability, observability, and cost.
                </p>
              </div>
            </div>
          </Reveal>

          <Reveal variant="slide-left" delay={120}>
            <WhatICanHelpWith />
          </Reveal>
        </div>
      </Section>

      <Footer />
    </main>
  )
}
