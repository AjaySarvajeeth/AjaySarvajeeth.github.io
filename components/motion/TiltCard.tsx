'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** 3D tilt toward the cursor, a cyan spotlight that follows it, and HUD corner brackets on hover. */
export function TiltCard({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const tilt =
      window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      const x = (e.clientX - r.left) / r.width
      const y = (e.clientY - r.top) / r.height
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        el.style.setProperty('--mx', `${x * 100}%`)
        el.style.setProperty('--my', `${y * 100}%`)
        if (tilt) {
          el.style.setProperty('--rx', `${(0.5 - y) * 7}deg`)
          el.style.setProperty('--ry', `${(x - 0.5) * 9}deg`)
        }
      })
    }
    const onLeave = () => {
      cancelAnimationFrame(raf)
      el.style.setProperty('--rx', '0deg')
      el.style.setProperty('--ry', '0deg')
    }
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
    }
  }, [])

  return (
    <div ref={ref} className={cn('tilt-card group/tilt relative rounded-2xl', className)}>
      {children}
      <div aria-hidden="true" className="tilt-overlay" />
      <div
        aria-hidden="true"
        className="hud-corners pointer-events-none absolute -inset-1.5 opacity-0 transition duration-300 group-hover/tilt:opacity-100"
      />
    </div>
  )
}
