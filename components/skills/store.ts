type State = {
  /** Index of the highlighted skill group */
  active: number
  /** True once the visitor picked a group; stops the auto-tour */
  pinned: boolean
  /** Skill under the pointer, in either the 3D galaxy or the HTML panel */
  hovered: string | null
}

let state: State = { active: 0, pinned: false, hovered: null }
const listeners = new Set<() => void>()

/** Tiny store shared by the HTML skills panel and the 3D galaxy (separate React renderers). */
export const skillStore = {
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
