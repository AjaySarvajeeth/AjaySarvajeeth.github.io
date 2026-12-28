import { projectStore } from '@/components/projects/store'
import { sound } from '@/components/sound/engine'
import { projects } from '@/data/projects'
import { world } from './world'

/** How long the camera takes to dive into a project's hologram screen before the case study opens */
export const FLIGHT_MS = 1150

let navigate: ((slug: string) => void) | null = null

/** The WorldScene registers the router here, so the 3D screens can open case studies too. */
export function setFlightNavigator(fn: ((slug: string) => void) | null) {
  navigate = fn
}

/** Starts the "dive into the screen" transition, then opens the case study. */
export function startFlight(slug: string) {
  if (world.flight || !navigate) return false
  const index = projects.findIndex((p) => p.slug === slug)
  if (index < 0) return false
  projectStore.set({ active: index, hovered: null })
  world.flight = { slug, index, start: performance.now() }
  // Fades the HTML layer out so the 3D screen fills the view (see globals.css)
  document.documentElement.dataset.warp = 'on'
  sound.play('whoosh')
  const go = navigate
  const from = window.location.pathname
  window.setTimeout(() => go(slug), FLIGHT_MS)
  // Never leave the page faded out if navigation didn't happen
  window.setTimeout(() => {
    if (world.flight && window.location.pathname === from) endFlight()
  }, FLIGHT_MS + 3000)
  return true
}

export function endFlight() {
  world.flight = null
  delete document.documentElement.dataset.warp
}

export function flightProgress() {
  return world.flight ? Math.min(1, (performance.now() - world.flight.start) / FLIGHT_MS) : 0
}
