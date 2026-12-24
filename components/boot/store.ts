type State = {
  /** Asset loading progress reported by the 3D scene, 0–100 */
  progress: number
  /** The 3D scene has rendered with its assets loaded */
  ready: boolean
}

let state: State = { progress: 0, ready: false }
const listeners = new Set<() => void>()

/**
 * Boot sequence state, shared between the overlay (main bundle) and the 3D scene (its own chunk).
 * The overlay only plays when an inline script in the root layout sets `<html data-boot="on">`.
 */
export const bootStore = {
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

export const BOOT_DONE_EVENT = 'boot:done'

/** False only while the boot overlay is covering the page; intro animations wait for it. */
export function isBootDone() {
  return typeof document === 'undefined' || document.documentElement.dataset.boot !== 'on'
}

/** Runs `fn` now, or once the boot overlay has finished. Returns a cleanup. */
export function afterBoot(fn: () => void) {
  if (isBootDone()) {
    fn()
    return () => {}
  }
  window.addEventListener(BOOT_DONE_EVENT, fn, { once: true })
  return () => window.removeEventListener(BOOT_DONE_EVENT, fn)
}
