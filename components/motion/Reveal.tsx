'use client'

import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'

export type RevealVariant = 'fade-up' | 'blur-in' | 'slide-left' | 'slide-right' | 'wipe' | 'scan' | 'line'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/**
 * Animates its children in the first time they scroll into view (styles live in globals.css).
 * Content already on screen at load is left untouched, so nothing flashes or hides from crawlers.
 */
export function Reveal({
  children,
  variant = 'fade-up',
  delay = 0,
  className
}: {
  children: ReactNode
  variant?: RevealVariant
  delay?: number
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)

  useIsomorphicLayoutEffect(() => {
    const el = ref.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const r = el.getBoundingClientRect()
    if (r.top < window.innerHeight * 0.92 && r.bottom > 0) return

    el.dataset.revealState = 'hidden'
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        el.dataset.revealState = 'shown'
        io.disconnect()
      },
      { rootMargin: '0px 0px -12% 0px' }
    )
    io.observe(el)
    return () => {
      io.disconnect()
      // The effect can re-run after the page has scrolled (React Strict Mode in dev, or returning
      // to /#projects); never leave an element hidden without an observer that would reveal it.
      if (el.dataset.revealState === 'hidden') delete el.dataset.revealState
    }
  }, [])

  return (
    <div
      ref={ref}
      data-reveal={variant}
      className={className}
      style={{ '--reveal-delay': `${delay}ms` } as CSSProperties}
    >
      {children}
    </div>
  )
}
