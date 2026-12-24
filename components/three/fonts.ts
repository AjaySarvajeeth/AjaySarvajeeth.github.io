'use client'

import { useEffect, useState } from 'react'

/** The page's next/font families (hashed names), for drawing text on canvases. */
export function fontFamilies() {
  const css = getComputedStyle(document.documentElement)
  return {
    sans: css.getPropertyValue('--font-sans').trim() || 'sans-serif',
    mono: css.getPropertyValue('--font-mono').trim() || 'monospace'
  }
}

/** True once the web fonts can be drawn on a canvas (otherwise text would render in a fallback). */
export function useFontsReady() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let alive = true
    const { sans, mono } = fontFamilies()
    const loads = [
      document.fonts.load(`600 40px ${sans}`),
      document.fonts.load(`500 40px ${sans}`),
      document.fonts.load(`600 40px ${mono}`)
    ]
    Promise.allSettled(loads).then(() => alive && setReady(true))
    return () => {
      alive = false
    }
  }, [])
  return ready
}
