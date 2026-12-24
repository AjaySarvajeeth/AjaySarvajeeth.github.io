'use client'

import Lenis from 'lenis'
import { useEffect } from 'react'

/** Inertial smooth scrolling (desktop wheel/trackpad; touch stays native) + smooth in-page anchors. */
export function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const lenis = new Lenis({ lerp: 0.11 })
    let raf = requestAnimationFrame(function loop(time) {
      lenis.raf(time)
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
      lenis.scrollTo(target)
      window.history.pushState(null, '', url.hash)
    }
    window.addEventListener('click', onClick, true)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('click', onClick, true)
      lenis.destroy()
    }
  }, [])

  return null
}
