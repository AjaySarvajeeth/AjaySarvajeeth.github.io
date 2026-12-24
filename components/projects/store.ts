type State = {
  /** Project shown front and center in the 3D carousel */
  active: number
  /** Project under the pointer (HTML card or 3D screen); pauses the carousel's auto-advance */
  hovered: number | null
}

let state: State = { active: 0, hovered: null }
const listeners = new Set<() => void>()

/** Shared by the HTML project cards and the 3D hologram carousel (separate React renderers). */
export const projectStore = {
  get: () => state,
  set(patch: Partial<State>) {
    state = { ...state, ...patch }
    listeners.forEach((listener) => listener())
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
}
