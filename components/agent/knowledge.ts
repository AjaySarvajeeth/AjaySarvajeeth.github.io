import { profile } from '@/data/profile'
import { projects } from '@/data/projects'
import { skillGroups } from '@/data/skills'

/** Where an answer's evidence lives on the site; the agent takes the visitor there. */
export type Target =
  | { kind: 'section'; id: string }
  | { kind: 'project'; slug: string }
  | { kind: 'skills'; group: number }
  | { kind: 'job'; index: number }

export type Doc = {
  id: string
  /** Short label shown on the citation chip */
  label: string
  /** Searchable text (title is weighted higher) */
  title: string
  text: string
  /** The answer, written only from the portfolio's own data */
  lead: string
  bullets?: string[]
  target: Target
}

/** Lower-cases a sentence's first letter for mid-sentence use, leaving acronyms like "LLM" alone */
export const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s)

const list = (items: string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

/** Everything the agent knows, derived from the same data files that render the site. */
export function buildKnowledge(): Doc[] {
  const docs: Doc[] = []
  const current = profile.experience.find((j) => j.current)

  docs.push({
    id: 'intro',
    label: 'About',
    title: `Who is ${profile.name} what does he do role about introduction`,
    text: `${profile.headline} ${profile.summary} ${profile.role} ${profile.location} forward deployed engineer`,
    lead: `${profile.name} is a ${profile.headline}`,
    bullets: [
      current ? `Currently ${current.role} at ${current.company}, based in ${profile.location}.` : `Based in ${profile.location}.`,
      'Focus: multi-agent orchestration (Google ADK, LangGraph), RAG over enterprise data, and MCP / A2A interoperability.'
    ],
    target: { kind: 'section', id: 'about' }
  })

  profile.principles.forEach((p, i) =>
    docs.push({
      id: `principle-${i}`,
      label: p.title,
      title: `${p.title} how he works approach principles`,
      text: p.body,
      lead: `“${p.title}” is one of the ways Ajay works: ${lowerFirst(p.body)}`,
      target: { kind: 'section', id: 'about' }
    })
  )

  profile.experience.forEach((job, i) =>
    docs.push({
      id: `job-${i}`,
      label: `${job.role}, ${job.company}`,
      title: `${job.role} ${job.company} ${job.current ? 'current job now today present' : ''}`,
      text: `${job.highlights.join(' ')} ${(job.tags ?? []).join(' ')} ${job.period}`,
      lead: `${job.current ? 'Right now he is' : 'He worked as'} ${job.role} at ${job.company} (${job.period}).`,
      bullets: job.highlights.slice(0, 3),
      target: { kind: 'job', index: i }
    })
  )

  docs.push({
    id: 'experience',
    label: 'Experience',
    title: 'experience years career how long background history worked companies',
    text: `${profile.stats[0].value} ${profile.stats[0].note} ${profile.experience.map((j) => `${j.role} ${j.company}`).join(' ')}`,
    lead: `${profile.stats[0].value} at ${profile.stats[0].note.replace(', since', ' since')}, moving from change and problem management through BI to agentic AI.`,
    bullets: profile.experience.map((j) => `${j.role} · ${j.company} · ${j.period}`),
    target: { kind: 'section', id: 'experience' }
  })

  projects.forEach((p) => {
    const study = (p.caseStudy ?? []).flatMap((c) => [c.title, c.body ?? '', ...(c.bullets ?? [])]).join(' ')
    docs.push({
      id: `project-${p.slug}`,
      label: p.title,
      title: `${p.title} ${p.tagline} project`,
      text: `${p.summary} ${p.impact.join(' ')} ${p.stack.join(' ')} ${study}`,
      lead: `${p.title}: ${p.summary}`,
      bullets: [...p.impact, `Stack: ${p.stack.join(', ')}.`],
      target: { kind: 'project', slug: p.slug }
    })
  })

  skillGroups.forEach((g, i) =>
    docs.push({
      id: `skills-${g.id}`,
      label: g.name,
      title: `${g.name} skills stack tools`,
      text: `${g.blurb} ${g.items.join(' ')}`,
      lead: `${g.name}: ${g.blurb} He works with ${list(g.items)}.`,
      target: { kind: 'skills', group: i }
    })
  )

  docs.push({
    id: 'certifications',
    label: 'Certifications',
    title: 'certifications certified certificates credentials',
    text: profile.certifications.map((c) => `${c.name} ${c.issuer}`).join(' '),
    lead: `He holds ${profile.certifications.length} certifications:`,
    bullets: profile.certifications.map((c) => `${c.name} (${c.issuer})`),
    target: { kind: 'section', id: 'certifications' }
  })

  docs.push({
    id: 'education',
    label: 'Education',
    title: 'education degree studied university college masters qualification',
    text: profile.education.map((e) => `${e.degree} ${e.school} ${e.period}`).join(' '),
    lead: 'Education:',
    bullets: profile.education.map((e) => `${e.degree}, ${e.school} (${e.period})`),
    target: { kind: 'section', id: 'education' }
  })

  docs.push({
    id: 'contact',
    label: 'Contact',
    title: 'contact hire email reach talk connect linkedin github message available opportunity',
    text: `${profile.email} ${profile.location} ${profile.timezone}`,
    lead: `Email ${profile.email}. He's in ${profile.location} (${profile.timezone}) and also on LinkedIn and GitHub.`,
    target: { kind: 'section', id: 'contact' }
  })

  return docs
}
