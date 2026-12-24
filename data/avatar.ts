export type AvatarConfig = {
  /** Rigged GLB in /public. Swap this file to use your own avatar. */
  url: string
  /** Height (world units) the model is scaled to, regardless of how it was exported. */
  height: number
  /** Turn the model so it faces the camera (radians). */
  rotationY?: number
  /** Clip names; when omitted, clips matching /idle/ and /wave|greet|hello/ are used. */
  clips: { idle?: string; wave?: string }
  /** Bone names for cursor tracking; when omitted, bones ending in "Neck"/"Head" are used. */
  bones?: { head?: string; neck?: string }
  credit?: { title: string; author: string; license: string; href: string }
}

// Placeholder until a personal avatar is ready. To swap it:
// 1. Export a rigged GLB with idle + wave clips (e.g. MetaPerson or MPFB2, animated via mesh2motion.org)
// 2. npx @gltf-transform/cli optimize my-avatar.glb public/models/avatar.glb --compress meshopt
// 3. Update the clip names and credit below (clip names: open the GLB in https://gltf-viewer.donmccurdy.com)
export const avatar: AvatarConfig = {
  url: '/models/avatar.glb',
  height: 1.85,
  rotationY: 0,
  clips: { idle: 'CharacterArmature|Idle', wave: 'CharacterArmature|Wave' },
  credit: {
    title: 'Hoodie Character',
    author: 'Quaternius',
    license: 'CC0',
    href: 'https://poly.pizza/m/gKLBoRsyKe'
  }
}
