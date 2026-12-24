'use client'

import { useEffect, type RefObject } from 'react'

/** Mutable state shared between the DOM and the render loop, so updates never re-render React. */
export const sceneState = {
  /** 0 while the hero is on screen → 1 once it has scrolled away */
  scroll: 0,
  /** World-space Y of the avatar's materialize/dissolve edge */
  edgeY: 0,
  /** True while that edge is crossing the body (spawns particles, brightens the beam) */
  edgeActive: false,
  /** performance.now() of the latest pulse (intro, wave) → floor shockwave + beam flash */
  pulseAt: -1e6
}

export function useHeroScroll(container: RefObject<HTMLElement>) {
  useEffect(() => {
    const update = () => {
      const el = container.current
      if (!el) return
      const r = el.getBoundingClientRect()
      sceneState.scroll = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height * 0.85)))
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [container])
}
