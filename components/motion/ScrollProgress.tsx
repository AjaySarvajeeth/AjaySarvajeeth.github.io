'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { isImmersive } from '@/lib/routes'

/** Thin glowing bar at the top of the viewport that tracks reading progress. */
export function ScrollProgress() {
  const bar = useRef<HTMLDivElement>(null)
  const pathname = usePathname()

  useEffect(() => {
    let raf = 0
    const update = () => {
      raf = 0
      const max = document.documentElement.scrollHeight - window.innerHeight
      const p = max > 0 ? Math.min(1, window.scrollY / max) : 0
      if (bar.current) bar.current.style.transform = `scaleX(${p})`
    }
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])

  if (isImmersive(pathname)) return null
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[2px]">
      <div
        ref={bar}
        className="h-full origin-left scale-x-0 bg-gradient-to-r from-cyan-400 via-cyan-200 to-violet-400 shadow-[0_0_12px_rgba(34,211,238,0.6)]"
      />
    </div>
  )
}
