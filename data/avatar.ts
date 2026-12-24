export type AvatarConfig = {
  /** Rigged GLB in /public. Swap this file to use your own avatar. */
  url: string
  /** Height (world units) the model is scaled to, regardless of how it was exported. */
  height: number
  /** Turn the model so it faces the camera (radians). */
  rotationY?: number
  /** Clip names; when omitted, clips matching /idle/, /wave|greet|hello/, /walk/ and /run/ are used.
   * Walk and run should be in-place loops: the scene moves the avatar itself. */
  clips: { idle?: string; wave?: string; walk?: string; run?: string }
  /** Bone names for cursor tracking; when omitted, bones ending in "Neck"/"Head" are used. */
  bones?: { head?: string; neck?: string }
}

// Placeholder until a personal avatar is ready: "Hoodie Character" by Quaternius, CC0 (no attribution
// required), https://poly.pizza/m/gKLBoRsyKe. To swap it:
// 1. Export a rigged GLB with idle, wave, walk and run clips (e.g. MetaPerson or MPFB2, animated via mesh2motion.org)
// 2. npx @gltf-transform/cli optimize my-avatar.glb public/models/avatar.glb --compress meshopt
// 3. Update the clip names below (clip names: open the GLB in https://gltf-viewer.donmccurdy.com)
export const avatar: AvatarConfig = {
  url: '/models/avatar.glb',
  height: 1.85,
  rotationY: 0,
  clips: {
    idle: 'CharacterArmature|Idle',
    wave: 'CharacterArmature|Wave',
    walk: 'CharacterArmature|Walk',
    run: 'CharacterArmature|Run'
  }
}
