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
  /** Animation-only GLB with the extra explore-mode clips (bound to the same bones by name) */
  actionsUrl?: string
  /** Smile morph target and its weight at rest and while waving */
  smile?: { morph: string; rest: number; wave: number }
}

// Ajay's avatar: generated with Avaturn (avaturn.me) from a photo, then animated with scripts/avatar
// (CC0 clips: Quaternius Universal Animation Library walk/jog, Mesh2Motion idle and greeting).
// To refresh it, export "Avatar (T-Pose)" from Avaturn and follow scripts/avatar/README.md.
export const avatar: AvatarConfig = {
  url: '/models/avatar.glb',
  height: 1.85,
  rotationY: 0,
  clips: { idle: 'Idle', wave: 'Wave', walk: 'Walk', run: 'Run' },
  // Jump, climb, district gestures and idle variations (scripts/avatar)
  actionsUrl: '/models/avatar-actions.glb',
  // Sculpted by scripts/avatar/smile.mjs (the Avaturn export has no facial blendshapes)
  smile: { morph: 'smile', rest: 0.7, wave: 1.3 }
}
