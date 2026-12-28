'use client'

import Lenis from 'lenis'
import { useEffect } from 'react'

let lenis: Lenis | null = null

/** Smoothly scrolls to a y position (Lenis when active, native smooth scrolling otherwise). */
export function smoothScrollTo(y: number) {
  const top = Math.max(0, Math.round(y))
  if (lenis) lenis.scrollTo(top, { duration: 1.6 })
  else window.scrollTo({ top, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}

/** Inertial smooth scrolling (desktop wheel/trackpad; touch stays native) + smooth in-page anchors. */
export function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const instance = new Lenis({ lerp: 0.11 })
    lenis = instance
    let raf = requestAnimationFrame(function loop(time) {
      instance.raf(time)
      raf = requestAnimationFrame(loop)
    })

    // Same-page links like "/#projects" would otherwise jump instantly
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const link = (e.target as Element | null)?.closest?.('a[href*="#"]') as HTMLAnchorElement | null
      if (!link) return
      const url = new URL(link.href, window.location.href)
      if (url.origin !== window.location.origin || url.pathname !== window.location.pathname || !url.hash) return
      const target = document.getElementById(decodeURIComponent(url.hash.slice(1)))
      if (!target) return
      e.preventDefault()
      // Capture phase on window runs before Next's <Link>, which would otherwise jump there instantly
      e.stopPropagation()
      // Lenis honours the target's scroll-margin-top (sections use scroll-mt-24 to clear the navbar)
      instance.scrollTo(target)
      window.history.pushState(null, '', url.hash)
    }
    window.addEventListener('click', onClick, true)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('click', onClick, true)
      instance.destroy()
      lenis = null
    }
  }, [])

  return null
}
