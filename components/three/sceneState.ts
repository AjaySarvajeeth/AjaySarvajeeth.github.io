/** Avatar ↔ platform signals shared inside the render loop (no React re-renders). */
export const sceneState = {
  /** Height of the avatar's materialize/dissolve edge, relative to the platform */
  edgeY: 0,
  /** True while that edge is crossing the body (spawns particles, brightens the beam) */
  edgeActive: false,
  /** performance.now() of the latest pulse (arrival, wave) → floor shockwave + beam flash */
  pulseAt: -1e6,
  /** performance.now() of the latest "wave at the visitor" request (e.g. the agent panel opening) */
  waveRequestAt: -1e6,
  /** Certifications capsule: open while the avatar stands at it; capsuleAt = when the lid popped (badge burst) */
  capsuleOpen: false,
  capsuleAt: -1e6
}
