export type Quality = 'high' | 'lite'

type NavigatorHints = Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }

/**
 * Picks the render tier once, before the canvas is created. `lite` (phones, tablets, low-core or
 * low-memory machines, data saver) trades glow, resolution and frame rate for battery and smoothness.
 * Force a tier with `?quality=lite` or `?quality=high`.
 */
export function detectQuality(): Quality {
  const forced = new URLSearchParams(window.location.search).get('quality')
  if (forced === 'lite' || forced === 'high') return forced
  const nav = navigator as NavigatorHints
  if (nav.connection?.saveData) return 'lite'
  if (window.matchMedia('(pointer: coarse)').matches) return 'lite'
  if ((nav.hardwareConcurrency ?? 8) <= 4) return 'lite'
  if ((nav.deviceMemory ?? 8) <= 4) return 'lite'
  return 'high'
}
