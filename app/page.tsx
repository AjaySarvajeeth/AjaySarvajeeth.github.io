import Link from 'next/link'
import {
  ArrowDown,
  ArrowUpRight,
  Award,
  Coins,
  Gamepad2,
  Gauge,
  Github,
  GraduationCap,
  Linkedin,
  Mail,
  ShieldCheck,
  Users,
  type LucideIcon
} from 'lucide-react'
import { AskAgentButton } from '@/components/agent/AskAgentButton'
import { CopyButton } from '@/components/CopyButton'
import { Footer } from '@/components/Footer'
import { DecodeText } from '@/components/motion/DecodeText'
import { Reveal } from '@/components/motion/Reveal'
import { TiltCard } from '@/components/motion/TiltCard'
import { ProjectCard } from '@/components/ProjectCard'
import { ProjectHoverSync } from '@/components/projects/ProjectHoverSync'
import { Section } from '@/components/Section'
import { SkillsPanel } from '@/components/skills/SkillsPanel'
import { profile } from '@/data/profile'
import { projects } from '@/data/projects'

const PRINCIPLE_ICONS: LucideIcon[] = [Users, Gauge, ShieldCheck, Coins]

const SIGNATURE_WORK = [
  {
    title: 'Agentic asset-enhancement platform',
    tag: 'Client work',
    desc: 'Google ADK + Gemini multi-agent system on Vertex AI Agent Engine: floor-plan analysis, room-mix optimisation and ROI evaluation, with HITL approvals and OpenTelemetry tracing.'
  },
  {
    title: 'Azure VM disk-resize agent',
    tag: '13 h/week saved',
    desc: 'Deterministic LangGraph workflow (ask → confirm → execute) on Azure Functions with an audit trail.',
    href: '/projects/azure-disk-resize-agent'
  },
  {
    title: 'Credit-card fraud detection',
    tag: 'ROC-AUC ~0.87',
    desc: 'Recall-first XGBoost with SHAP explanations, packaged for batch and single inference.',
    href: '/projects/fraud-detection-xgboost'
  },
  {
    title: 'Offline RAG chatbot',
    tag: 'Fully local',
    desc: 'LLaMA + FAISS retrieval over process and policy documents, with source citations.',
    href: '/projects/offline-rag-llama'
  }
]

const buttonClass =
  'inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/15 transition hover:bg-white/15 hover:ring-cyan-300/40'

const currentJob = profile.experience.find((job) => job.current)

/** Shown in the hero slot only when WebGL is unavailable (see globals.css). */
function HeroFallback() {
  const initials = profile.name
    .split(' ')
    .map((part) => part[0])
    .join('')
  return (
    <div className="webgl-fallback absolute inset-0 items-center justify-center" aria-hidden="true">
      <div className="relative h-64 w-64 rounded-full bg-gradient-to-br from-cyan-400/20 via-transparent to-violet-400/20 ring-1 ring-white/10">
        <div className="absolute inset-6 rounded-full ring-1 ring-cyan-300/20" />
        <div className="absolute inset-0 flex items-center justify-center font-mono text-5xl text-white/80">
          {initials}
        </div>
      </div>
    </div>
  )
}

function SceneHint({ children }: { children: React.ReactNode }) {
  return (
    <p className="scene-hint pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap font-mono text-[11px] text-white/40">
      {children}
    </p>
  )
}

function SignatureWork() {
  return (
    <div className="glass h-full rounded-2xl p-6">
      <p className="text-xs font-medium uppercase tracking-widest text-white/60">Signature work</p>
      <h3 className="mt-2 text-lg font-semibold tracking-tight">AI systems I’ve shipped</h3>
      <div className="mt-4 space-y-3">
        {SIGNATURE_WORK.map((item) => {
          const body = (
            <>
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium text-white/90">{item.title}</p>
                <span className="shrink-0 rounded-full bg-cyan-300/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-cyan-200/80 ring-1 ring-cyan-300/20">
                  {item.tag}
                </span>
              </div>
              <p className="mt-1 text-sm text-white/65">{item.desc}</p>
            </>
          )
          return item.href ? (
            <Link
              key={item.title}
              href={item.href}
              className="block rounded-xl border border-white/10 bg-black/30 p-4 transition hover:border-cyan-300/30 hover:bg-black/40"
            >
              {body}
            </Link>
          ) : (
            <div key={item.title} className="rounded-xl border border-white/10 bg-black/30 p-4">
              {body}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function HowIWork() {
  return (
    <div className="glass flex h-full flex-col rounded-2xl p-6">
      <p className="text-xs font-medium uppercase tracking-widest text-white/60">How I work</p>
      <h3 className="mt-2 text-lg font-semibold tracking-tight">Production-first, customer-facing</h3>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {profile.principles.map((p, i) => {
          const Icon = PRINCIPLE_ICONS[i % PRINCIPLE_ICONS.length]
          return (
            <div key={p.title} className="rounded-xl border border-white/10 bg-black/30 p-4">
              <Icon className="h-4 w-4 text-cyan-300" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-white/90">{p.title}</p>
              <p className="mt-1 text-sm text-white/65">{p.body}</p>
            </div>
          )
        })}
      </div>
      <div className="mt-6 flex flex-wrap gap-3 md:mt-auto md:pt-6">
        <a href="#projects" className={buttonClass}>
          Explore projects <ArrowDown className="h-4 w-4" />
        </a>
        <a href="/resume.pdf" className={buttonClass}>
          Resume <ArrowUpRight className="h-4 w-4" />
        </a>
      </div>
    </div>
  )
}

export default function Home() {
  return (
    <main className="overflow-x-clip">
      {/* HERO */}
      <section className="relative">
        <div className="site-container grid md:min-h-[calc(100svh-4.5rem)] md:grid-cols-2 md:items-center">
          <div className="relative z-10 pt-12 md:py-20">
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
              className="mt-5 text-balance text-4xl font-semibold tracking-tight motion-safe:animate-fade-up md:text-6xl 2xl:text-7xl"
              style={{ animationDelay: '80ms' }}
            >
              <span className="block text-lg font-medium text-white/55 md:text-xl 2xl:text-2xl">Hi, I&apos;m</span>
              <DecodeText text={profile.name} delay={350} className="gradient-text" />
            </h1>
            <p
              className="mt-5 max-w-xl text-pretty text-base text-white/70 motion-safe:animate-fade-up md:text-lg 2xl:max-w-2xl 2xl:text-xl"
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
              <Link
                href="/explore"
                className={`${buttonClass} px-4 text-cyan-100 ring-cyan-300/50 backdrop-blur hover:shadow-[0_0_24px_-6px_rgba(34,211,238,0.8)]`}
              >
                <Gamepad2 className="h-4 w-4" /> Explore in 3D
              </Link>
              <a href={profile.links.github} className={`${buttonClass} px-4 backdrop-blur`}>
                <Github className="h-4 w-4" /> GitHub <ArrowUpRight className="h-4 w-4" />
              </a>
              <a href={profile.links.linkedin} className={`${buttonClass} px-4 backdrop-blur`}>
                <Linkedin className="h-4 w-4" /> LinkedIn <ArrowUpRight className="h-4 w-4" />
              </a>
              <a href={`mailto:${profile.email}`} className={`${buttonClass} px-4 backdrop-blur`}>
                <Mail className="h-4 w-4" /> Email
              </a>
              <AskAgentButton
                className={`${buttonClass} px-4 ring-cyan-300/40 backdrop-blur hover:shadow-[0_0_24px_-6px_rgba(34,211,238,0.7)]`}
              />
            </div>

            <div
              className="mt-10 grid grid-cols-3 gap-2 motion-safe:animate-fade-up sm:gap-3"
              style={{ animationDelay: '320ms' }}
            >
              {profile.stats.map((s) => (
                <div key={s.label} className="rounded-2xl border border-white/10 bg-black/40 p-3 backdrop-blur sm:p-5">
                  <p className="text-[11px] text-white/60 sm:text-xs">{s.label}</p>
                  <p className="mt-1 text-sm font-semibold tracking-tight sm:text-2xl">{s.value}</p>
                  <p className="mt-1 hidden text-xs text-white/55 sm:block">{s.note}</p>
                </div>
              ))}
            </div>
          </div>

          {/* The fixed 3D world projects the avatar into this box */}
          <div data-scene-slot="hero" className="relative h-[460px] sm:h-[560px] md:h-full md:min-h-[560px]">
            <HeroFallback />
            <SceneHint>
              <span className="[@media(hover:none)]:hidden">move your cursor · click the avatar (again)</span>
              <span className="hidden [@media(hover:none)]:inline">tap the avatar (again)</span>
            </SceneHint>
          </div>
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-6 hidden md:block">
          <div className="site-container">
            <a
              href="#about"
              className="pointer-events-auto inline-flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.35em] text-white/40 transition hover:text-cyan-200"
            >
              <span className="relative h-8 w-px overflow-hidden bg-white/15" aria-hidden="true">
                <span className="scroll-cue-dot absolute left-0 top-0 h-2 w-px bg-cyan-300" />
              </span>
              Scroll
            </a>
          </div>
        </div>
      </section>

      {/* ABOUT */}
      <Section id="about" index="01" title="About" subtitle={profile.summary} slot="about">
        <div className="grid gap-5 md:grid-cols-2">
          <Reveal variant="slide-right">
            <SignatureWork />
          </Reveal>
          <Reveal variant="slide-left" delay={120}>
            <HowIWork />
          </Reveal>
        </div>
      </Section>

      {/* PROJECTS */}
      <Section
        id="projects"
        index="02"
        title="Projects"
        subtitle="Agentic automation, applied ML and GenAI, built around real-world constraints: cost, observability and reliability."
      >
        {/* The fixed 3D world projects the hologram screens into this strip */}
        <div data-scene-slot="projects" className="relative -mt-2 mb-8 h-[300px] md:h-[380px]">
          <SceneHint>
            <span className="[@media(hover:none)]:hidden">hover a card · click the front screen to dive in</span>
            <span className="hidden [@media(hover:none)]:inline">tap the front screen to dive in</span>
          </SceneHint>
        </div>
        <div id="project-grid" className="grid scroll-mt-24 gap-5 md:grid-cols-2">
          {projects.map((p, i) => (
            <Reveal key={p.slug} variant="scan" delay={(i % 2) * 140} className="rounded-2xl">
              <ProjectHoverSync index={i} id={`project-${p.slug}`}>
                <TiltCard className="h-full">
                  <ProjectCard project={p} />
                </TiltCard>
              </ProjectHoverSync>
            </Reveal>
          ))}
        </div>
        <Reveal variant="fade-up">
          <a
            href={profile.links.github}
            className="mt-8 inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.25em] text-white/55 transition hover:text-cyan-200"
          >
            More on GitHub <ArrowUpRight className="h-4 w-4" />
          </a>
        </Reveal>
      </Section>

      {/* STACK */}
      <Section
        id="stack"
        index="03"
        title="AI stack"
        subtitle="The tools I reach for, mapped as a galaxy: six clusters from agent frameworks to the cloud they run on."
      >
        <div className="grid gap-6 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:items-center">
          <div data-scene-slot="skills" className="relative h-[360px] md:order-last md:h-[max(540px,50vh)]">
            <SceneHint>hover a node · click to pin a cluster</SceneHint>
          </div>
          <Reveal variant="blur-in">
            <SkillsPanel />
          </Reveal>
        </div>
      </Section>

      {/* EXPERIENCE */}
      <Section
        id="experience"
        index="04"
        title="Experience"
        subtitle="Six years at IBM and Kyndryl: from change and problem management, through BI and analytics, to shipping agentic AI for enterprise clients."
      >
        <div className="journey-grid xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:gap-10 2xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
          <ol className="relative ml-2 space-y-6 border-l border-white/10 pl-6 md:ml-3 md:pl-10">
            {profile.experience.map((job, i) => (
              <li key={`${job.role}-${job.period}`} id={`job-${i}`} className="relative scroll-mt-28">
                <span
                  aria-hidden="true"
                  className={`absolute -left-[31px] top-7 h-3 w-3 rounded-full ring-4 ring-black md:-left-[47px] ${
                    job.current ? 'bg-cyan-300 shadow-[0_0_14px_rgba(34,211,238,0.9)]' : 'bg-white/30'
                  }`}
                />
                <Reveal variant="slide-right" delay={i * 60}>
                  <article className="glass rounded-2xl p-6 lg:grid lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-10 2xl:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 lg:block">
                      <h3 className="text-lg font-semibold tracking-tight">
                        {job.role}{' '}
                        <span className="font-normal text-white/50 lg:block">
                          <span className="lg:hidden">· </span>
                          {job.company}
                        </span>
                      </h3>
                      <p className="font-mono text-xs uppercase tracking-wider text-cyan-200/70 lg:mt-3">{job.period}</p>
                    </div>
                    <ul className="mt-4 space-y-2 text-sm text-white/70 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0">
                      {job.highlights.map((h) => (
                        <li key={h} className="flex gap-2">
                          <span className="mt-[7px] inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-300/60" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                    {job.tags?.length ? (
                      <div className="mt-4 flex flex-wrap gap-2 lg:col-start-1 lg:row-start-2 lg:self-start">
                        {job.tags.map((t) => (
                          <span
                            key={t}
                            className="rounded-full bg-white/5 px-3 py-1 text-xs text-white/70 ring-1 ring-white/10"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </article>
                </Reveal>
              </li>
            ))}
          </ol>
          {/* Wide screens: the avatar walks the timeline in this sticky stage (see world.ts "journey") */}
          <div className="webgl-only relative hidden xl:block">
            <div data-scene-slot="journey" className="sticky top-24 h-[calc(100svh-8rem)]">
              <SceneHint>one gate per role · keep scrolling</SceneHint>
            </div>
          </div>
        </div>

        <div id="education" className="mt-12 scroll-mt-28">
          <Reveal variant="fade-up">
            <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.3em] text-white/50">
              <GraduationCap className="h-4 w-4 text-cyan-300" aria-hidden="true" /> Education
            </p>
          </Reveal>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {profile.education.map((ed, i) => (
              <Reveal key={ed.degree} variant="wipe" delay={i * 110}>
                <div className="glass h-full rounded-2xl p-5">
                  <p className="text-sm font-medium text-white/90">{ed.degree}</p>
                  <p className="mt-1 text-sm text-white/60">{ed.school}</p>
                  <p className="mt-3 font-mono text-xs text-cyan-200/70">{ed.period}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </Section>

      {/* CERTIFICATIONS */}
      <Section
        id="certifications"
        index="05"
        title="Certifications"
        subtitle="Breadth across agentic AI, cloud architecture, analytics and service management."
        slot="certs"
      >
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {profile.certifications.map((c, i) => (
            <Reveal key={c.name} variant="wipe" delay={i * 110}>
              <div className="glass relative flex h-full items-center gap-4 overflow-hidden rounded-2xl p-5 transition hover:border-cyan-300/30">
                <span
                  aria-hidden="true"
                  className="absolute inset-y-4 left-0 w-px bg-gradient-to-b from-transparent via-cyan-300/80 to-transparent"
                />
                <Award className="h-5 w-5 shrink-0 text-cyan-300/80" aria-hidden="true" />
                <div>
                  <p className="text-sm text-white/85">{c.name}</p>
                  <p className="mt-0.5 font-mono text-[11px] uppercase tracking-wider text-white/45">{c.issuer}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </Section>

      {/* CONTACT */}
      <Section
        id="contact"
        index="06"
        title="Contact"
        subtitle="Want to talk agentic AI, LLMOps, or getting an ML system into production? I’m happy to connect."
      >
        <div className="grid gap-6 md:grid-cols-2 md:items-center">
          <Reveal variant="slide-right">
            <div className="glass rounded-2xl p-6">
              <p className="text-sm text-white/70">
                Email me at{' '}
                <a className="text-white hover:underline" href={`mailto:${profile.email}`}>
                  {profile.email}
                </a>
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <CopyButton value={profile.email} />
                <a href={profile.links.github} className={buttonClass}>
                  <Github className="h-4 w-4" /> GitHub
                </a>
                <a href={profile.links.linkedin} className={buttonClass}>
                  <Linkedin className="h-4 w-4" /> LinkedIn
                </a>
                <a href="/resume.pdf" className={buttonClass}>
                  Resume <ArrowUpRight className="h-4 w-4" />
                </a>
              </div>
              <dl className="mt-6 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 rounded-xl border border-white/10 bg-black/30 p-4 text-xs">
                {currentJob ? (
                  <>
                    <dt className="font-mono uppercase tracking-wider text-cyan-200/70">Currently</dt>
                    <dd className="text-white/70">
                      {currentJob.role} · {currentJob.company}
                    </dd>
                  </>
                ) : null}
                <dt className="font-mono uppercase tracking-wider text-cyan-200/70">Based in</dt>
                <dd className="text-white/70">{profile.location}</dd>
                <dt className="font-mono uppercase tracking-wider text-cyan-200/70">Timezone</dt>
                <dd className="text-white/70">{profile.timezone}</dd>
              </dl>
            </div>
          </Reveal>
          <div data-scene-slot="contact" className="h-[420px] md:h-[520px]" />
        </div>
      </Section>

      <Footer />
    </main>
  )
}
