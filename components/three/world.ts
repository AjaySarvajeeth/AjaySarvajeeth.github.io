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
  /** Hologram project screens */
  panels: number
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
  /** Sticky slot: the station is reached when the slot starts sticking ('start') or stops ('end') */
  sticky?: 'start' | 'end'
  /** How far ahead of this station's camera the avatar walks (default WALK_LEAD) */
  lead?: number
  /** Params used when the slot isn't laid out (narrow screens) and the station falls back to `section` */
  ambient?: Params
}

export const HERO_POS = new THREE.Vector3(0, 0, 0)
export const CONTACT_POS = new THREE.Vector3(0, 0, -66)
export const GALAXY_POS = new THREE.Vector3(0, 1.3, -35)
/** Center of the hologram project carousel (the screen in front faces +z) */
export const PANELS_POS = new THREE.Vector3(0, 1.3, -21)
/** The avatar walks this far ahead of the (unshaken) station camera, so it lands on each platform */
export const WALK_LEAD = 5.4

const hidden = { avatar: 0, stage: 0, net: 0, galaxy: 0, rail: 0, panels: 0 }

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
    slot: 'projects',
    camera: [0, 1.4, -13.4],
    compactCamera: [0, 1.4, -13.1],
    target: [0, 1.3, -21],
    params: { ...hidden, net: 0.35, panels: 1, veilBase: 0, veilOut: 0.55 },
    arc: 0.4
  },
  {
    name: 'project-grid',
    section: 'project-grid',
    camera: [-0.6, 1.05, -15.4],
    target: [0.4, 1.3, -28],
    params: { ...hidden, net: 0.6, panels: 0.25, veilBase: 0.58, veilOut: 0 },
    arc: 0.3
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
    // Wide screens: the avatar walks the rail in a sticky stage beside the timeline, one gate per role.
    // Narrower layouts have no stage, so this falls back to an ambient station on the section.
    name: 'journey-start',
    slot: 'journey',
    sticky: 'start',
    section: 'experience',
    camera: [1.1, 1.75, -38.6],
    target: [0, 0.95, -44],
    params: { ...hidden, avatar: 1, rail: 1, veilBase: 0, veilOut: 0.55 },
    ambient: { ...hidden, rail: 1, veilBase: 0.5, veilOut: 0 },
    arc: 0.8
  },
  {
    name: 'journey-end',
    slot: 'journey',
    sticky: 'end',
    camera: [1.1, 1.75, -48],
    target: [0, 0.95, -53.4],
    params: { ...hidden, avatar: 1, rail: 1, veilBase: 0, veilOut: 0.55 },
    arc: 0
  },
  {
    // The avatar strides on down the rail and dissolves, then rebuilds on the Contact platform
    name: 'certifications',
    section: 'certifications',
    camera: [-0.8, 1.7, -54.5],
    target: [0.4, 0.9, -66],
    lead: 8,
    params: { ...hidden, rail: 0.6, veilBase: 0.5, veilOut: 0 },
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
  params: Params
  /** Scroll position (px) at which this station is fully reached */
  key: number
  /** Slot element; its box is read live each frame (it may be sticky) */
  el: HTMLElement | null
}

/** Reads station positions from the DOM; call on resize / layout changes, not every frame. */
export function measureStations(): MeasuredStation[] {
  const vh = window.innerHeight
  const sy = window.scrollY
  const out: MeasuredStation[] = []
  for (const def of STATIONS) {
    const el = def.slot ? document.querySelector<HTMLElement>(`[data-scene-slot="${def.slot}"]`) : null
    if (el && el.offsetParent !== null) {
      const r = el.getBoundingClientRect()
      if (def.sticky) {
        // A sticky slot holds still while its column scrolls past: measure the column instead
        const column = (el.parentElement ?? el).getBoundingClientRect()
        const stickTop = parseFloat(getComputedStyle(el).top) || 0
        const start = column.top + sy - stickTop
        const end = column.bottom + sy - r.height - stickTop
        out.push({ def, params: def.params, key: def.sticky === 'start' ? start : end, el })
      } else {
        out.push({ def, params: def.params, key: r.top + sy + r.height / 2 - vh / 2, el })
      }
    } else if (def.section && !(def.slot && def.sticky === 'end')) {
      const section = document.getElementById(def.section)
      if (!section) continue
      out.push({
        def,
        params: (def.slot && def.ambient) || def.params,
        key: section.getBoundingClientRect().top + sy - vh * 0.2,
        el: null
      })
    }
  }
  for (let i = 1; i < out.length; i++) out[i].key = Math.max(out[i].key, out[i - 1].key + 1)
  // A station whose slot sits too close to the page end (tall windows) could never be fully reached;
  // pull the last keys back so the final station always completes at the bottom of the page
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh)
  for (let i = out.length - 1; i >= 0; i--) {
    out[i].key = Math.min(out[i].key, i === out.length - 1 ? maxScroll : out[i + 1].key - 1)
  }
  return out
}

/** Live world state, written by the timeline driver each frame and read by scene components. */
export const world = {
  params: { ...STATIONS[0].params } as Params,
  /** Clear (spotlit) area of the readability veil, in uv space: x0, y0, x1, y1 */
  veilRect: new THREE.Vector4(0, 0, 1, 1),
  /** Where the platform currently stands (it teleports between hero and contact) */
  avatarAt: HERO_POS.clone(),
  /** The avatar walks the length of the world: hero → into the tunnel, then along the rail to Contact */
  walker: {
    pos: HERO_POS.clone(),
    /** Facing angle around y (0 = toward +z, i.e. the hero camera) */
    yaw: 0,
    /** Smoothed ground speed (units/s), drives idle → walk → run */
    speed: 0,
    /** Standing still on the hero or contact platform, facing the camera */
    home: true
  },
  /** Project whose case study is open (the camera holds in front of its screen); null on the home page */
  caseIndex: null as number | null,
  /** 0 → scroll-driven home world, 1 → parked in front of the case study's screen */
  caseBlend: 0,
  /** Fly-into-a-project-screen transition; null while scroll drives the camera */
  flight: null as null | { slug: string; index: number; start: number },
  velocity: new THREE.Vector3(),
  speed: 0,
  compact: false,
  /** performance.now() of the last scroll event, so transitions can settle once scrolling stops */
  lastScrollAt: 0
}

export const smootherstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
