import { skillGroups } from '@/data/skills'
import { buildKnowledge, type Doc } from './knowledge'

const STOP = new Set(
  'a an and are as at be but by can could did do does for from had has have he him his how i in is it its me my of on or so tell than that the their them then there these they this to us was we were what when where which who whom why will with would you your ajay ajays sarvajeeth about any some show please much many'.split(
    ' '
  )
)

/** Query words that should also match these index words */
const SYNONYMS: Record<string, string[]> = {
  rag: ['retrieval', 'faiss', 'embedding', 'vector', 'grounded'],
  retrieval: ['rag'],
  agent: ['agentic', 'multi', 'orchestration', 'langgraph', 'adk'],
  agentic: ['agent'],
  llm: ['gemini', 'llama', 'genai', 'language'],
  genai: ['llm', 'gemini', 'rag'],
  gcp: ['google', 'vertex', 'bigquery', 'cloud'],
  google: ['gcp', 'vertex', 'adk', 'gemini'],
  aws: ['amazon', 'sagemaker', 'lambda'],
  azure: ['microsoft', 'function'],
  cloud: ['gcp', 'azure', 'aws', 'vertex'],
  mlops: ['llmops', 'evaluation', 'tracing', 'monitoring'],
  llmops: ['mlops', 'evaluation', 'tracing'],
  observability: ['tracing', 'opentelemetry', 'langsmith', 'langfuse', 'monitoring'],
  eval: ['evaluation'],
  evaluation: ['eval', 'evaluate'],
  hire: ['contact', 'email', 'connect'],
  reach: ['contact', 'email'],
  job: ['current', 'role', 'work'],
  work: ['experience', 'role'],
  years: ['experience', 'career'],
  degree: ['education'],
  study: ['education', 'degree'],
  cert: ['certification'],
  python: ['python', 'fastapi', 'pydantic'],
  ml: ['machine', 'learning', 'xgboost', 'supervised'],
  machine: ['ml'],
  fraud: ['credit', 'xgboost'],
  hitl: ['human', 'loop', 'approval', 'confirm'],
  safe: ['safety', 'guardrail', 'policy', 'human', 'approval'],
  guardrail: ['policy', 'safe'],
  cost: ['token', 'spend', 'monitoring'],
  offline: ['local', 'private'],
  private: ['offline', 'local', 'privacy']
}

/** Words that clearly point at one doc, so "who is ajay" doesn't lose to a page that mentions him */
const INTENTS: Array<[RegExp, string]> = [
  [/\b(who (is|are)|what (does|do) (he|you|ajay) do|introduce|tell me about (him|ajay|yourself))\b/, 'intro'],
  [/\b(contact|hire|email|reach|get in touch|connect)\b/, 'contact'],
  [/\b(certif\w*)\b/, 'certifications'],
  [/\b(education|degree|stud(y|ied)|university|college)\b/, 'education'],
  [/\b(how many years|how long|years of experience|experience)\b/, 'experience'],
  [/\b(current(ly)?|right now|today|where does he work|present)\b/, 'job-0']
]

function stem(w: string) {
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3)
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1)
  return w
}

export function tokenize(text: string) {
  return text
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^a-z0-9+#]+/)
    .filter((w) => w && !STOP.has(w))
    .map(stem)
}

type Indexed = { doc: Doc; tf: Map<string, number>; len: number }

let index: { docs: Indexed[]; df: Map<string, number>; avg: number } | null = null

function getIndex() {
  if (index) return index
  const docs = buildKnowledge().map((doc) => {
    const tf = new Map<string, number>()
    const add = (w: string, n: number) => tf.set(w, (tf.get(w) ?? 0) + n)
    tokenize(doc.title).forEach((w) => add(w, 3))
    tokenize(`${doc.text} ${doc.lead} ${(doc.bullets ?? []).join(' ')}`).forEach((w) => add(w, 1))
    let len = 0
    tf.forEach((n) => (len += n))
    return { doc, tf, len }
  })
  const df = new Map<string, number>()
  docs.forEach((d) => d.tf.forEach((_, w) => df.set(w, (df.get(w) ?? 0) + 1)))
  const avg = docs.reduce((s, d) => s + d.len, 0) / docs.length
  index = { docs, df, avg }
  return index
}

export type Hit = { doc: Doc; score: number }

/** BM25 over the portfolio, with light synonym expansion and a few intent shortcuts. */
export function search(query: string): Hit[] {
  const { docs, df, avg } = getIndex()
  const terms = new Map<string, number>()
  for (const w of tokenize(query)) {
    terms.set(w, Math.max(terms.get(w) ?? 0, 1))
    for (const s of SYNONYMS[w] ?? []) terms.set(stem(s), Math.max(terms.get(stem(s)) ?? 0, 0.4))
  }
  const N = docs.length
  const k1 = 1.2
  const b = 0.75
  const q = query.toLowerCase()
  const intent = INTENTS.find(([re]) => re.test(q))?.[1]
  return docs
    .map(({ doc, tf, len }) => {
      let score = 0
      terms.forEach((weight, w) => {
        const f = tf.get(w)
        if (!f) return
        const idf = Math.log(1 + (N - (df.get(w) ?? 0) + 0.5) / ((df.get(w) ?? 0) + 0.5))
        score += weight * idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * len) / avg)))
      })
      if (doc.id === intent) score += 6
      return { doc, score }
    })
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score)
}

/** Skills named in the question, so the galaxy can light up the exact node */
export function mentionedSkills(query: string) {
  const q = ` ${query.toLowerCase()} `
  const found: Array<{ group: number; item: string }> = []
  skillGroups.forEach((g, group) =>
    g.items.forEach((item) => {
      const name = item.toLowerCase()
      const short = name.replace(/^google |^azure |^aws /, '')
      if (q.includes(` ${name} `) || q.includes(` ${name}?`) || (short.length > 2 && new RegExp(`\\b${short.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(q)))
        found.push({ group, item })
    })
  )
  return found
}

export const MIN_SCORE = 2.2
