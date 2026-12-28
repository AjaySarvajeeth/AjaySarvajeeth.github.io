'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { isImmersive } from '@/lib/routes'

const INTERACTIVE = 'a, button, [role="button"], input, textarea, select, summary, canvas'

/** Glowing ring that trails the cursor and expands over interactive elements (mouse/trackpad only). */
export function CursorGlow() {
  const ring = useRef<HTMLDivElement>(null)
  const [enabled, setEnabled] = useState(false)
  const pathname = usePathname()

  useEffect(() => {
    setEnabled(
      window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
  }, [])

  useEffect(() => {
    const el = ring.current
    if (!enabled || !el) return
    const target = { x: 0, y: 0 }
    const pos = { x: 0, y: 0 }
    let raf = 0
    let visible = false

    // Only animate while the ring is catching up, so an idle page doesn't burn frames
    const step = () => {
      pos.x += (target.x - pos.x) * 0.22
      pos.y += (target.y - pos.y) * 0.22
      el.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0) translate(-50%, -50%)`
      raf = Math.abs(target.x - pos.x) + Math.abs(target.y - pos.y) > 0.2 ? requestAnimationFrame(step) : 0
    }
    const onMove = (e: PointerEvent) => {
      target.x = e.clientX
      target.y = e.clientY
      if (!visible) {
        visible = true
        pos.x = target.x
        pos.y = target.y
        el.style.opacity = '1'
      }
      el.dataset.active = String(
        !!(e.target as Element | null)?.closest?.(INTERACTIVE) || document.body.style.cursor === 'pointer'
      )
      if (!raf) raf = requestAnimationFrame(step)
    }
    const onLeave = () => {
      visible = false
      el.style.opacity = '0'
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
    }
    // The ring unmounts on immersive routes, so re-attach when coming back
  }, [enabled, pathname])

  if (!enabled || isImmersive(pathname)) return null
  return (
    <div
      ref={ring}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-[80] h-5 w-5 rounded-full border border-cyan-300/60 opacity-0 shadow-[0_0_10px_rgba(34,211,238,0.35)] transition-[width,height,opacity,background-color,border-color] duration-300 data-[active=true]:h-8 data-[active=true]:w-8 data-[active=true]:border-cyan-200/80 data-[active=true]:bg-cyan-300/10"
    />
  )
}
