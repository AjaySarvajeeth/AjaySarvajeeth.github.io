import { profile } from '@/data/profile'
import { projects } from '@/data/projects'
import { skillGroups } from '@/data/skills'
import layout from './layout.json'

export type District = { name: string; kicker: string; sub: string; color: string; fog: string }

/** Each zone of the island is a themed district with its own palette and title card. */
export const DISTRICTS: Record<string, District> = {
  plaza: { name: 'Neural Core', kicker: 'District 00', sub: 'Arrival · start here', color: '#22d3ee', fog: '#0b0918' },
  projects: { name: 'Holo Lab', kicker: 'District 01', sub: `Projects · ${projects.length} case files`, color: '#22d3ee', fog: '#061019' },
  skills: { name: 'Neural Tree', kicker: 'District 02', sub: `Skills · ${skillGroups.length} branches`, color: '#a78bfa', fog: '#0f0a1e' },
  experience: { name: 'Time Tunnel', kicker: 'District 03', sub: `Career · ${profile.experience.length} roles`, color: '#2dd4bf', fog: '#04110f' },
  certs: { name: 'The Vault', kicker: 'District 04', sub: `Certifications · ${profile.certifications.length} badges`, color: '#fbbf24', fog: '#120d06' },
  contact: { name: 'The Portal', kicker: 'District 05', sub: 'Contact · step through', color: '#f472b6', fog: '#150818' },
  lookout: { name: 'Observatory', kicker: 'District 06', sub: 'Lookout · map of the island', color: '#38bdf8', fog: '#071020' },
  spring: { name: 'The Spring', kicker: 'Hidden', sub: 'Where the island ends', color: '#7dd3fc', fog: '#06101a' }
}

export type Pad = { id: string; district: string; pos: [number, number, number]; yaw: number }

/** Teleport pads, one per district; `yaw` is the direction you face on arrival. */
export const PADS: Pad[] = [
  { id: 'pad-plaza', district: 'plaza', pos: [0, 0, -5.4], yaw: Math.PI },
  { id: 'pad-projects', district: 'projects', pos: [0, 0, -12.2], yaw: Math.PI },
  { id: 'pad-skills', district: 'skills', pos: [12.2, 0, 2.2], yaw: Math.PI / 2 },
  { id: 'pad-experience', district: 'experience', pos: [-13, 0, 0], yaw: -Math.PI / 2 },
  { id: 'pad-certs', district: 'certs', pos: [9.3, 0, 10.2], yaw: 0.9 },
  { id: 'pad-contact', district: 'contact', pos: [-5.6, 0, 7.6], yaw: -0.6 },
  { id: 'pad-lookout', district: 'lookout', pos: [19.6, 2.4, -16.4], yaw: -2.4 },
  { id: 'pad-spring', district: 'spring', pos: [-0.8, 0, 18.2], yaw: 0.4 }
]

/** Light trails on the ground leading from the plaza to each district. */
export const ROUTES: Array<{ district: string; points: Array<[number, number]> }> = [
  { district: 'projects', points: [[0, -7], [0, -12]] },
  { district: 'skills', points: [[7, 0], [13, 2.4], [15.2, 2.8]] },
  { district: 'experience', points: [[-7, 0], [-14.2, 0]] },
  { district: 'certs', points: [[5, 5], [9.6, 10.6]] },
  { district: 'contact', points: [[-5, 5], [-8.7, 11.8]] },
  { district: 'lookout', points: [[5, -5], [10.5, -6.6], [17.1, -4.4]] }
]

/** Start year of a role ("Nov 2024 – Present" → 2024). */
export function roleYear(index: number) {
  const m = profile.experience[index]?.period.match(/\d{4}/)
  return m ? Number(m[0]) : null
}

export const ZONE_IDS = layout.zones.map((z) => z.id)
