'use client'

import { useEffect, type RefObject } from 'react'

// Pointer in normalized device coords of the 3D container (y up). Values go beyond ±1 when the
// cursor is outside the canvas, so the avatar keeps following it across the whole page.
export const scenePointer = { x: 0, y: 0 }

export function useScenePointer(container: RefObject<HTMLElement>) {
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const el = container.current
      if (!el) return
      const r = el.getBoundingClientRect()
      scenePointer.x = ((e.clientX - r.left) / r.width) * 2 - 1
      scenePointer.y = -((e.clientY - r.top) / r.height) * 2 + 1
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [container])
}

const UI_SELECTOR = 'a, button, input, textarea, select, label, summary, [role="button"], [role="tab"]'

/**
 * The 3D canvas listens to pointer events on the whole page (it sits behind the content),
 * so ignore events that actually landed on a link, button or form control.
 */
export function isUiTarget(event: Event) {
  const target = event.target as Element | null
  return !!target?.closest?.(UI_SELECTOR)
}
