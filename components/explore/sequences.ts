import * as THREE from 'three'
import { projects } from '@/data/projects'
import { sound } from '@/components/sound/engine'
import { DISTRICTS, PADS, type Pad } from './districts'
import { director, easeInOut, easeOut, finishAll, fly, fx, releaseCamera, tween, wait } from './director'
import layout from './layout.json'
import { saveReturnPose } from './Player'
import { exploreStore } from './store'
import { fallsOrigin } from './water'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const INTRO_KEY = 'explore:intro'
/** Matches the HUD loader's fade-out, so opening shots aren't hidden behind it */
const LOADER_FADE = 0.9

/** Chase-camera pose behind someone standing at `feet` facing `yaw`. */
function chaseAt(feet: THREE.Vector3, yaw: number) {
  const look = feet.clone().add(V(0, 1.45, 0))
  const camYaw = yaw + Math.PI
  const p = director.chase.pitch
  const d = director.chase.dist
  const pos = look.clone().add(V(Math.sin(camYaw) * Math.cos(p), Math.sin(p), Math.cos(camYaw) * Math.cos(p)).multiplyScalar(d))
  return { pos, look }
}

async function run(seq: () => Promise<void>) {
  if (director.busy) return false
  director.busy = true
  director.locked++
  try {
    await seq()
  } finally {
    director.locked = Math.max(0, director.locked - 1)
    director.busy = false
    director.skipping = false
  }
  return true
}

const scanOut = (s = 0.55) => tween(s, (k) => (director.reveal = 1 - k))
const scanIn = (s = 0.7) => tween(s, (k) => (director.reveal = k))
const kick = (deg: number, s: number) => tween(s, (k) => (director.fovKick = Math.sin(k * Math.PI) * deg))

// ---------------------------------------------------------------- arrival
export function shouldPlayIntro() {
  if (director.reduced) return false
  try {
    return !sessionStorage.getItem(INTRO_KEY)
  } catch {
    return false
  }
}

/** Establishing shot: sweep in over the waterfall and the island, land behind the avatar as he scans in. */
export function playIntro() {
  try {
    sessionStorage.setItem(INTRO_KEY, '1')
  } catch {}
  return run(async () => {
    exploreStore.set({ cinematic: true })
    director.reveal = 0
    const { origin, dir } = fallsOrigin()
    director.shot = { pos: V(-60, 34, 70), look: V(0, 0, 0) }
    await wait(LOADER_FADE * 0.6)
    const end = director.chase
    const falls = V(origin.x, -3, origin.y)
    await fly(
      [
        V(-60, 34, 70),
        V(origin.x + dir.x * 14 - 6, 2, origin.y + dir.y * 14),
        V(-16, 9, 22),
        V(0, 5.5, 19),
        end.pos.clone()
      ],
      [V(0, 0, 0), falls, V(0, 2, 2), V(0, 2.5, 0), end.look.clone()],
      7,
      easeInOut,
      (k) => {
        if (k > 0.86 && director.reveal === 0) sound.play('materialize')
      }
    )
    await scanIn(1.1)
    releaseCamera()
    exploreStore.set({ cinematic: false })
  })
}

export function skipCinematic() {
  if (!director.busy) return
  director.skipping = true
  finishAll()
}

// ---------------------------------------------------------------- teleport
export function teleportTo(pad: Pad) {
  return run(async () => {
    exploreStore.set({ travel: null, card: null, map: false, cinematic: true })
    sound.play('teleport')
    fx.emit({ kind: 'flash', color: DISTRICTS[pad.district].color, ms: 500 })
    await scanOut(0.5)
    const feet = V(...pad.pos)
    const dest = chaseAt(feet, pad.yaw)
    const from = director.cam.pos.clone()
    const fromLook = director.cam.look.clone()
    const apex = from.clone().lerp(dest.pos, 0.5).add(V(0, 16 + from.distanceTo(dest.pos) * 0.25, 0))
    let moved = false
    await fly([from, apex, dest.pos], [fromLook, fromLook.clone().lerp(dest.look, 0.5), dest.look], director.reduced ? 0.01 : 1.9, easeInOut, (k) => {
      if (!moved && k > 0.45) {
        moved = true
        director.teleport = { x: feet.x, y: feet.y, z: feet.z, yaw: pad.yaw }
      }
    })
    fx.emit({ kind: 'warp', ms: 500 })
    sound.play('materialize')
    releaseCamera()
    await scanIn(0.7)
    exploreStore.set({ cinematic: false })
    exploreStore.unlock('traveller')
  })
}

// ---------------------------------------------------------------- Holo Lab dive
function screenOf(i: number) {
  const k = layout.kiosks[i]
  const n = V(Math.sin(k.yaw), 0, Math.cos(k.yaw))
  const center = V(k.pos[0], 2.55, k.pos[2]).addScaledVector(n, -0.2)
  return { center, n }
}

/** Fly into a project's hologram screen, then open its case study. */
export function diveInto(i: number, navigate: () => void) {
  if (director.reduced) {
    saveReturnPose(i)
    navigate()
    return Promise.resolve(true)
  }
  return run(async () => {
    exploreStore.set({ card: null })
    sound.play('whoosh')
    const { center, n } = screenOf(i)
    const from = director.cam.pos.clone()
    await fly([from, center.clone().addScaledVector(n, 2.4).add(V(0, 0.15, 0)), center.clone().addScaledVector(n, 0.15)], [director.cam.look.clone(), center, center], 1.15, easeInOut, (k) => {
      director.fovKick = -12 * easeOut(Math.max(0, (k - 0.6) / 0.4))
    })
    fx.emit({ kind: 'flash', color: '#a5f3fc', ms: 700 })
    saveReturnPose(i)
    // Keep the camera parked in the screen while the route changes
    director.locked++
    navigate()
  })
}

/** Back from a case study: start inside that screen and pull back to the player. */
export function flyOutOf(i: number) {
  return run(async () => {
    const { center, n } = screenOf(i)
    director.shot = { pos: center.clone().addScaledVector(n, 0.15), look: center.clone() }
    // Hold inside the screen while the loading veil fades
    await wait(LOADER_FADE)
    fx.emit({ kind: 'flash', color: '#a5f3fc', ms: 500 })
    await fly([director.shot.pos.clone(), center.clone().addScaledVector(n, 2.6), director.chase.pos.clone()], [center, center, director.chase.look.clone()], 1.3, easeOut)
    releaseCamera()
  })
}

// ---------------------------------------------------------------- observatory map
const MAP_POS = V(2, 64, 30)
const MAP_LOOK = V(0, 0, 2)

export function enterMap() {
  return run(async () => {
    exploreStore.set({ card: null, map: true, cinematic: false })
    sound.play('whoosh')
    const scope = V(...(layout.telescope.pos as [number, number, number])).add(V(0, 1.4, 0))
    await fly([director.cam.pos.clone(), scope.clone().add(V(1, 1, 1)), V(14, 40, 4), MAP_POS], [director.cam.look.clone(), scope.clone().add(V(-2, 0.3, 2)), V(2, 0, -2), MAP_LOOK], 2.2)
    // Hold the overhead view until a district is picked or the map is closed
    director.locked++
  })
}

export function exitMap(to?: Pad) {
  if (!exploreStore.get().map) return
  director.locked = Math.max(0, director.locked - 1)
  exploreStore.set({ map: false })
  if (to) {
    void teleportTo(to)
    return
  }
  void run(async () => {
    await fly([director.cam.pos.clone(), V(14, 30, 4), director.chase.pos.clone()], [director.cam.look.clone(), V(10, 0, -8), director.chase.look.clone()], 1.6)
    releaseCamera()
  })
}

// ---------------------------------------------------------------- portal
/** Step through the contact portal: rush into the swirl, come out facing it with the contact card open. */
export function portalWarp() {
  return run(async () => {
    const { pos, yaw } = layout.portal
    const n = V(Math.sin(yaw), 0, Math.cos(yaw))
    const center = V(pos[0], 2.75, pos[2])
    exploreStore.set({ card: null, cinematic: true })
    sound.play('portal')
    const from = director.cam.pos.clone()
    const fromLook = director.cam.look.clone()
    void scanOut(0.8)
    await fly([from, center.clone().addScaledVector(n, 3), center.clone().addScaledVector(n, -0.6)], [fromLook, center, center.clone().addScaledVector(n, -4)], 1.2, easeInOut, (k) => {
      director.fovKick = 28 * easeInOut(k)
    })
    fx.emit({ kind: 'warp', ms: 900 })
    sound.play('warp')
    // Out the other side: standing in front of the portal, turned to face back out
    const feet = V(pos[0], 0, pos[2]).addScaledVector(n, 2.6)
    director.teleport = { x: feet.x, y: 0, z: feet.z, yaw }
    await wait(0.15)
    const dest = chaseAt(feet, yaw)
    const front = center.clone().addScaledVector(n, 1.2)
    await fly([front, dest.pos], [center, dest.look], 1.0, easeOut, (k) => {
      director.fovKick = 28 * (1 - easeOut(k))
    })
    director.fovKick = 0
    releaseCamera()
    await scanIn(0.6)
    exploreStore.set({ cinematic: false, card: 'contact' })
  })
}

// ---------------------------------------------------------------- Time Tunnel
/** Passing a career gate: a short time-warp (lens rush, colour shift) and the year counter. */
export function timeWarp(from: number, to: number) {
  if (director.reduced) {
    exploreStore.set({ year: { from: to, to, key: Date.now() } })
    return
  }
  sound.play('warp')
  fx.emit({ kind: 'warp', ms: 650 })
  exploreStore.set({ year: { from, to, key: Date.now() } })
  void kick(16, 0.7)
}

export { PADS }
export const padById = (id: string) => PADS.find((p) => p.id === id) ?? null
export const projectCount = projects.length
