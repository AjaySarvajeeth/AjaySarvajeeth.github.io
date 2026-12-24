import * as THREE from 'three'

/**
 * The page is one continuous 3D world. Each "station" is a camera pose tied to a place on the
 * page: either a section (ambient: the camera drifts through the scene behind the content) or a
 * `data-scene-slot` element (the focal point is projected into that box, so 3D content sits in
 * the layout like an embedded element). Scrolling interpolates between consecutive stations.
 */

export type Params = {
  /** Avatar materialization (0 dissolved → 1 fully visible) */
  avatar: number
  /** Platform, beam and grid floor */
  stage: number
  /** Deep-network tunnel brightness */
  net: number
  /** Skill galaxy assembly (0 scattered → 1 assembled) */
  galaxy: number
  /** Experience rail */
  rail: number
  /** Darkening applied everywhere (keeps text readable over busy 3D) */
  veilBase: number
  /** Extra darkening outside the active slot */
  veilOut: number
}

type Vec3 = [number, number, number]

export type StationDef = {
  name: string
  section?: string
  slot?: string
  camera: Vec3
  /** Narrow (portrait) layouts: a slightly pulled-back camera keeps the subject inside the slot */
  compactCamera?: Vec3
  target: Vec3
  params: Params
  /** Height of the arc flown on the way *into* this station */
  arc?: number
}

export const HERO_POS = new THREE.Vector3(0, 0, 0)
export const CONTACT_POS = new THREE.Vector3(0, 0, -66)
export const GALAXY_POS = new THREE.Vector3(0, 1.3, -35)

const hidden = { avatar: 0, stage: 0, net: 0, galaxy: 0, rail: 0 }

export const STATIONS: StationDef[] = [
  {
    name: 'hero',
    slot: 'hero',
    camera: [0, 1.25, 5.4],
    compactCamera: [0, 1.3, 7.0],
    target: [0, 1.0, 0],
    params: { ...hidden, avatar: 1, stage: 1, net: 1, veilBase: 0, veilOut: 0.6 }
  },
  {
    name: 'about',
    section: 'about',
    camera: [0.5, 1.75, -1.2],
    target: [0, 1.25, -12],
    params: { ...hidden, net: 1, veilBase: 0.45, veilOut: 0 },
    arc: 0.9
  },
  {
    name: 'projects',
    section: 'projects',
    camera: [-0.6, 1.05, -11.6],
    target: [0.4, 1.3, -24],
    params: { ...hidden, net: 0.8, veilBase: 0.58, veilOut: 0 },
    arc: 0.4
  },
  {
    name: 'stack',
    slot: 'skills',
    camera: [0, 1.6, -23.5],
    compactCamera: [0, 1.8, -15.8],
    target: [0, 1.3, -35],
    params: { ...hidden, galaxy: 1, veilBase: 0, veilOut: 0.5 },
    arc: 0.5
  },
  {
    name: 'experience',
    section: 'experience',
    camera: [1.4, 2.0, -40],
    target: [-0.6, 1.0, -51],
    params: { ...hidden, rail: 1, veilBase: 0.5, veilOut: 0 },
    arc: 0.8
  },
  {
    name: 'certifications',
    section: 'certifications',
    camera: [-0.8, 1.6, -50.5],
    target: [0.4, 1.0, -62],
    params: { ...hidden, rail: 0.7, veilBase: 0.55, veilOut: 0 },
    arc: 0.4
  },
  {
    name: 'contact',
    slot: 'contact',
    camera: [0, 1.25, -60.6],
    compactCamera: [0, 1.3, -58.6],
    target: [0, 1.0, -66],
    params: { ...hidden, avatar: 1, stage: 1, veilBase: 0, veilOut: 0.5 },
    arc: 0.5
  }
]

export type MeasuredStation = {
  def: StationDef
  /** Scroll position (px) at which this station is fully reached */
  key: number
  /** Slot box in document coordinates */
  slot: { left: number; top: number; width: number; height: number } | null
}

/** Reads station positions from the DOM; call on resize / layout changes, not every frame. */
export function measureStations(): MeasuredStation[] {
  const vh = window.innerHeight
  const sy = window.scrollY
  const out: MeasuredStation[] = []
  for (const def of STATIONS) {
    if (def.slot) {
      const el = document.querySelector<HTMLElement>(`[data-scene-slot="${def.slot}"]`)
      if (!el || el.offsetParent === null) continue
      const r = el.getBoundingClientRect()
      const slot = { left: r.left, top: r.top + sy, width: r.width, height: r.height }
      out.push({ def, key: slot.top + slot.height / 2 - vh / 2, slot })
    } else if (def.section) {
      const el = document.getElementById(def.section)
      if (!el) continue
      out.push({ def, key: el.getBoundingClientRect().top + sy - vh * 0.2, slot: null })
    }
  }
  for (let i = 1; i < out.length; i++) out[i].key = Math.max(out[i].key, out[i - 1].key + 1)
  return out
}

/** Live world state, written by the timeline driver each frame and read by scene components. */
export const world = {
  params: { ...STATIONS[0].params } as Params,
  /** Clear (spotlit) area of the readability veil, in uv space: x0, y0, x1, y1 */
  veilRect: new THREE.Vector4(0, 0, 1, 1),
  /** Where the avatar + platform currently stand (they teleport between hero and contact) */
  avatarAt: HERO_POS.clone(),
  /** Nearest station name */
  station: 'hero',
  velocity: new THREE.Vector3(),
  speed: 0,
  compact: false
}

export const smootherstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
