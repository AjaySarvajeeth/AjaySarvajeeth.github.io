import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { profile } from '@/data/profile'
import { projects } from '@/data/projects'
import { Reveal } from '@/components/motion/Reveal'
import { AgentFlow } from '@/components/projects/AgentFlow'
import { ReturnToWorld } from '@/components/explore/ReturnToWorld'

export function generateStaticParams() {
  return projects.map((p) => ({ slug: p.slug }))
}

type PageProps = {
  params: { slug: string }
}

export function generateMetadata({ params }: PageProps): Metadata {
  const project = projects.find((p) => p.slug === params.slug)
  if (!project) return {}
  const title = `${project.title} · ${profile.name}`
  const url = `/projects/${project.slug}/`
  // openGraph/twitter replace the layout's objects wholesale, so always provide an image
  const images = [{ url: project.video?.poster ?? project.image ?? '/og.jpg', alt: project.title }]
  return {
    title,
    description: project.summary,
    alternates: { canonical: url },
    openGraph: { title, description: project.tagline, type: 'article', url, images },
    twitter: { card: 'summary_large_image', title, description: project.tagline, images }
  }
}

export default function ProjectPage({ params }: PageProps) {
  const project = projects.find((p) => p.slug === params.slug)

  if (!project) {
    notFound()
  }

  return (
    <main className="mx-auto w-full max-w-4xl overflow-x-clip px-6 py-16 2xl:max-w-5xl">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Link href="/#projects" className="text-sm text-white/70 hover:text-white">
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true">←</span> Back to projects
          </span>
        </Link>
        <ReturnToWorld slug={project.slug} className="inline-flex items-center gap-2 text-sm text-cyan-200/90 hover:text-white" />
      </div>

      <h1 className="mt-6 text-balance text-3xl font-semibold tracking-tight md:text-4xl">
        {project.title}
      </h1>
      <p className="mt-2 text-white/70">{project.tagline}</p>

      {project.video ? (
        <div className="mt-6 overflow-hidden rounded-2xl border border-white/10 bg-black/80">
          <video
            className="max-h-[70vh] w-full bg-black object-contain"
            controls
            playsInline
            preload="metadata"
            poster={project.video.poster}
          >
            <source src={project.video.src} type="video/mp4" />
          </video>
        </div>
      ) : project.image ? (
        <div className="mt-6 overflow-hidden rounded-2xl border border-white/10 bg-black/80">
          <img
            src={project.image}
            alt={project.title}
            className="h-60 w-full object-contain bg-black/30"
          />
        </div>
      ) : null}

      {project.flow ? <AgentFlow flow={project.flow} /> : null}

      <div className="glass mt-6 rounded-2xl p-6">
        <p className="text-sm text-white/80">{project.summary}</p>

        <div className="mt-5 grid gap-6 md:grid-cols-2">
          <div>
            <h2 className="text-sm font-semibold">Impact</h2>
            <ul className="mt-3 space-y-2 text-sm text-white/70">
              {project.impact.map((x) => (
                <li key={x} className="flex gap-2">
                  <span className="mt-1 inline-block h-2 w-2 rounded-full bg-white/40" />
                  <span>{x}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-semibold">Stack</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {project.stack.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-white/5 px-3 py-1 text-xs text-white/70 ring-1 ring-white/10"
                >
                  {tag}
                </span>
              ))}
            </div>

            {project.links?.github || project.links?.demo || project.links?.docs ? (
              <div className="mt-5 flex flex-wrap gap-3">
                {project.links.github ? (
                  <a
                    href={project.links.github}
                    className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/15 transition hover:bg-white/15"
                  >
                    GitHub <span aria-hidden="true">↗</span>
                  </a>
                ) : null}
                {project.links.demo ? (
                  <a
                    href={project.links.demo}
                    className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/15 transition hover:bg-white/15"
                  >
                    Demo <span aria-hidden="true">↗</span>
                  </a>
                ) : null}
                {project.links.docs ? (
                  <a
                    href={project.links.docs}
                    className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/15 transition hover:bg-white/15"
                  >
                    Docs <span aria-hidden="true">↗</span>
                  </a>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mt-10 grid gap-6">
        {project.caseStudy?.length ? (
          <div className="grid gap-6">
            {project.caseStudy.map((sec, i) => (
              <Reveal key={sec.title} variant={i % 2 ? 'slide-left' : 'slide-right'} delay={60}>
                <section className="glass rounded-2xl p-6">
                  <h2 className="text-base font-semibold">{sec.title}</h2>
                  {sec.body ? <p className="mt-2 text-sm text-white/70">{sec.body}</p> : null}
                  {sec.bullets?.length ? (
                    <ul className="mt-4 space-y-2 text-sm text-white/70">
                      {sec.bullets.map((x) => (
                        <li key={x} className="flex gap-2">
                          <span className="mt-1 inline-block h-2 w-2 rounded-full bg-white/40" />
                          <span>{x}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              </Reveal>
            ))}
          </div>
        ) : null}

        <Link
          href="/#projects"
          className="glass inline-flex items-center justify-center rounded-2xl px-6 py-4 text-sm text-white/80 transition hover:text-white"
        >
          Browse more projects
        </Link>
      </div>
    </main>
  )
}
