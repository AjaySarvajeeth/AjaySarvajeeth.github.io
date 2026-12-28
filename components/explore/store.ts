import { profile } from '@/data/profile'
import { projects } from '@/data/projects'
import { skillGroups } from '@/data/skills'
import { PADS, DISTRICTS } from './districts'
import layout from './layout.json'

export type Vec3 = [number, number, number]

export type InteractKind = 'project' | 'skill' | 'job' | 'cert' | 'contact' | 'resume' | 'core' | 'pad' | 'telescope'

export type Interactable = {
  id: string
  kind: InteractKind
  index: number
  /** Where the player stands to use it */
  pos: Vec3
  radius: number
  label: string
  verb: string
}

const ahead = (p: number[], yaw: number, d: number): Vec3 => [p[0] + Math.sin(yaw) * d, 0, p[2] + Math.cos(yaw) * d]

// Gates run south → north; the newest role (first in the resume) is the last gate
const jobAtGate = (gate: number) => profile.experience.length - 1 - gate - (layout.gates.length - profile.experience.length)

export const interactables: Interactable[] = [
  {
    id: 'core',
    kind: 'core',
    index: 0,
    pos: [0, 0, 3.3],
    radius: 3.6,
    label: profile.name,
    verb: 'About me'
  },
  ...layout.kiosks.slice(0, projects.length).map((k, i) => ({
    id: `project-${i}`,
    kind: 'project' as const,
    index: i,
    pos: ahead(k.pos, k.yaw, 1.7),
    radius: 2.3,
    label: projects[i].title,
    verb: 'Open case study'
  })),
  ...layout.garden.crystals.slice(0, skillGroups.length).map((c, i) => ({
    id: `skill-${i}`,
    kind: 'skill' as const,
    index: i,
    pos: c.pos as Vec3,
    radius: 1.9,
    label: skillGroups[i].name,
    verb: 'Inspect'
  })),
  ...layout.gates
    .map((g, i) => ({ g, job: jobAtGate(i) }))
    .filter(({ job }) => job >= 0 && job < profile.experience.length)
    .map(({ g, job }) => ({
      id: `job-${job}`,
      kind: 'job' as const,
      index: job,
      pos: g.pos as Vec3,
      radius: 2.6,
      label: `${profile.experience[job].role} · ${profile.experience[job].company}`,
      verb: 'Read'
    })),
  ...layout.podiums.slice(0, profile.certifications.length).map((p, i) => ({
    id: `cert-${i}`,
    kind: 'cert' as const,
    index: i,
    pos: p.pos as Vec3,
    radius: 1.7,
    label: profile.certifications[i].name,
    verb: 'Inspect'
  })),
  {
    id: 'contact',
    kind: 'contact',
    index: 0,
    pos: ahead(layout.portal.pos, layout.portal.yaw, 1.8),
    radius: 3,
    label: 'Contact portal',
    verb: 'Get in touch'
  },
  {
    id: 'resume',
    kind: 'resume',
    index: 0,
    pos: layout.terminal.pos as Vec3,
    radius: 1.9,
    label: 'Resume terminal',
    verb: 'Download resume'
  },
  {
    id: 'telescope',
    kind: 'telescope',
    index: 0,
    pos: [layout.telescope.pos[0] + 0.9, layout.telescope.pos[1], layout.telescope.pos[2] + 0.9],
    radius: 1.6,
    label: 'Observatory telescope',
    verb: 'Open island map'
  },
  ...PADS.map((p, i) => ({
    id: p.id,
    kind: 'pad' as const,
    index: i,
    pos: p.pos,
    radius: 1.1,
    label: `Teleport pad · ${DISTRICTS[p.district].name}`,
    verb: 'Fast travel'
  }))
]

export const interactableById = new Map(interactables.map((i) => [i.id, i]))

export const ACHIEVEMENTS = [
  { id: 'first-steps', title: 'First steps', body: 'You walked onto the campus.' },
  { id: 'summit', title: 'Summit', body: 'Climbed the lookout.' },
  { id: 'explorer', title: 'Explorer', body: 'Visited every zone on the island.' },
  { id: 'void', title: 'Into the void', body: 'Pushed a data cube off the island.' },
  { id: 'reader', title: 'Due diligence', body: 'Read every role on the experience path.' },
  { id: 'collector', title: 'Shard collector', body: 'Found every hidden data shard. Press G for hologram mode.' },
  { id: 'traveller', title: 'Phase shift', body: 'Teleported across the island.' },
  { id: 'rider', title: 'Hover mode', body: 'Rode the hoverboard.' },
  { id: 'vault', title: 'Vault cracked', body: 'Unlocked every certification badge.' }
] as const

export type AchievementId = (typeof ACHIEVEMENTS)[number]['id']

type Toast = { key: number; title: string; body: string; kind: 'achievement' | 'info' }

type State = {
  ready: boolean
  near: string | null
  card: string | null
  zone: string | null
  visited: string[]
  shards: number[]
  achievements: AchievementId[]
  read: number[]
  toast: Toast | null
  help: boolean
  trophies: boolean
  hologram: boolean
  /** Letterboxed cinematic: HUD hidden, input locked */
  cinematic: boolean
  /** Fast-travel menu, opened from this pad */
  travel: string | null
  /** Observatory overhead map */
  map: boolean
  board: boolean
  /** Time Tunnel year counter */
  year: { from: number; to: number; key: number } | null
}

const KEY = 'explore:progress'
const HELP_KEY = 'explore:help'

function helpSeen() {
  try {
    return !!sessionStorage.getItem(HELP_KEY)
  } catch {
    return false
  }
}

/** The welcome/controls sheet shows once per session (not again after a case study). */
export function markHelpSeen() {
  try {
    sessionStorage.setItem(HELP_KEY, '1')
  } catch {}
}

function load(): Partial<State> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}

let state: State = {
  ready: false,
  near: null,
  card: null,
  zone: null,
  visited: [],
  shards: [],
  achievements: [],
  read: [],
  toast: null,
  help: true,
  trophies: false,
  hologram: false,
  cinematic: false,
  travel: null,
  map: false,
  board: false,
  year: null
}
const listeners = new Set<() => void>()
let toastKey = 0

function persist() {
  try {
    const { visited, shards, achievements, read } = state
    localStorage.setItem(KEY, JSON.stringify({ visited, shards, achievements, read }))
  } catch {}
}

/** HUD state shared between the 3D scene (R3F renderer) and the DOM overlay. */
export const exploreStore = {
  get: () => state,
  set(patch: Partial<State>) {
    state = { ...state, ...patch }
    listeners.forEach((l) => l())
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  restore() {
    const saved = load()
    exploreStore.set({
      visited: saved.visited ?? [],
      shards: saved.shards ?? [],
      achievements: saved.achievements ?? [],
      read: saved.read ?? [],
      help: !(saved.achievements ?? []).includes('first-steps') && !helpSeen()
    })
  },
  toast(title: string, body: string, kind: Toast['kind'] = 'info') {
    exploreStore.set({ toast: { key: ++toastKey, title, body, kind } })
  },
  unlock(id: AchievementId) {
    if (state.achievements.includes(id)) return false
    const a = ACHIEVEMENTS.find((x) => x.id === id)!
    exploreStore.set({ achievements: [...state.achievements, id] })
    exploreStore.toast(a.title, a.body, 'achievement')
    persist()
    return true
  },
  visit(zone: string) {
    if (state.zone !== zone) exploreStore.set({ zone })
    if (state.visited.includes(zone)) return
    exploreStore.set({ visited: [...state.visited, zone] })
    persist()
    if (zone === 'lookout') exploreStore.unlock('summit')
    if (layout.zones.every((z) => state.visited.includes(z.id))) exploreStore.unlock('explorer')
  },
  collect(shard: number) {
    if (state.shards.includes(shard)) return
    exploreStore.set({ shards: [...state.shards, shard] })
    persist()
    if (state.shards.length >= layout.shards.length) exploreStore.unlock('collector')
    else exploreStore.toast('Data shard', `${state.shards.length} of ${layout.shards.length} found`)
  },
  markRead(job: number) {
    if (state.read.includes(job)) return
    exploreStore.set({ read: [...state.read, job] })
    persist()
    if (profile.experience.every((_, i) => state.read.includes(i))) exploreStore.unlock('reader')
  }
}

/** Where the player is and where the camera looks; written every frame by the scene, read by the HUD. */
export const live = {
  pos: { x: layout.spawn.pos[0], y: 0, z: layout.spawn.pos[2] },
  vel: { x: 0, z: 0 },
  /** A climbable wall is right in front of the player */
  canClimb: false,
  yaw: layout.spawn.yaw,
  camYaw: 0
}
