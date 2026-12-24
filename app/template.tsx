'use client'

import { useEffect, useState, type ReactNode } from 'react'

let hasMounted = false

/**
 * Re-mounts on every client-side navigation: plays a scanline sweep + blur-in for the new page.
 * The first (server-rendered) load is left alone so it hydrates without a mismatch.
 */
export default function Template({ children }: { children: ReactNode }) {
  const [animate] = useState(() => typeof window !== 'undefined' && hasMounted)
  useEffect(() => {
    hasMounted = true
  }, [])

  return (
    <div className={animate ? 'page-enter' : undefined}>
      {animate ? <div aria-hidden="true" className="page-scanline" /> : null}
      {children}
    </div>
  )
}
