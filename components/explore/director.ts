import * as THREE from 'three'

type Tween = { dur: number; t: number; fn: (k: number) => void; resolve: () => void }
type FxEvent = { kind: 'warp' | 'flash'; color?: string; ms?: number }

/**
 * Cinematic control shared by the scene and the HUD: timed tweens, camera shots that take over from
 * the chase camera, input locking, the avatar's scan-in/out and pending teleports.
 */
export const director = {
  /** While set, the camera sits here instead of following the player */
  shot: null as null | { pos: THREE.Vector3; look: THREE.Vector3 },
  /** Where the camera actually is (written every frame by the player) */
  cam: { pos: new THREE.Vector3(), look: new THREE.Vector3() },
  /** Where the chase camera wants to be right now, and its orbit settings */
  chase: { pos: new THREE.Vector3(), look: new THREE.Vector3(), pitch: 0.32, dist: 7.2 },
  baseFov: 50,
  fovKick: 0,
  /** >0 disables movement and interaction */
  locked: 0,
  /** Avatar visibility, 0 (gone) to 1 (fully materialized) */
  reveal: 1,
  teleport: null as null | { x: number; y: number; z: number; yaw: number },
  /** Seconds of slow blend back to the chase camera after a shot */
  release: 0,
  /** Kiosk the visitor came back from (a case study), for the fly-out */
  returnKiosk: null as number | null,
  reduced: false,
  skipping: false,
  busy: false,
  tweens: [] as Tween[]
}

export function tween(dur: number, fn: (k: number) => void): Promise<void> {
  return new Promise((resolve) => {
    if (dur <= 0 || director.skipping) {
      fn(1)
      resolve()
      return
    }
    director.tweens.push({ dur, t: 0, fn, resolve })
  })
}

export const wait = (s: number) => tween(s, () => {})

export function tick(dt: number) {
  const list = director.tweens
  for (let i = list.length - 1; i >= 0; i--) {
    const tw = list[i]
    tw.t = Math.min(tw.dur, tw.t + dt)
    tw.fn(tw.t / tw.dur)
    if (tw.t >= tw.dur) {
      list.splice(i, 1)
      tw.resolve()
    }
  }
}

/** Jump every running tween to its end (skip a cinematic). */
export function finishAll() {
  const list = director.tweens.splice(0)
  list.forEach((tw) => {
    tw.fn(1)
    tw.resolve()
  })
}

export function resetDirector() {
  director.tweens.splice(0)
  Object.assign(director, { shot: null, fovKick: 0, locked: 0, reveal: 1, teleport: null, release: 0, skipping: false, busy: false })
}

export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)

/** Fly the camera through `points` while looking along `looks` (both smoothed curves). */
export function fly(points: THREE.Vector3[], looks: THREE.Vector3[], dur: number, ease = easeInOut, onProgress?: (k: number) => void) {
  const path = new THREE.CatmullRomCurve3(points, false, 'centripetal')
  const look = looks.length > 1 ? new THREE.CatmullRomCurve3(looks, false, 'centripetal') : null
  const shot = { pos: points[0].clone(), look: looks[0].clone() }
  director.shot = shot
  return tween(dur, (k) => {
    const e = ease(k)
    path.getPoint(e, shot.pos)
    if (look) look.getPoint(e, shot.look)
    onProgress?.(k)
  })
}

/** Hand the camera back to the player with a soft blend. */
export function releaseCamera() {
  director.shot = null
  director.release = 0.9
}

// ---------------------------------------------------------------- screen effects (DOM overlay)
const fxListeners = new Set<(e: FxEvent) => void>()
export const fx = {
  emit(e: FxEvent) {
    fxListeners.forEach((l) => l(e))
  },
  subscribe(l: (e: FxEvent) => void) {
    fxListeners.add(l)
    return () => {
      fxListeners.delete(l)
    }
  }
}
