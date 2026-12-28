'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { isImmersive } from '@/lib/routes'

let hasMounted = false

/**
 * Re-mounts on every client-side navigation: plays a scanline sweep + blur-in for the new page.
 * The first (server-rendered) load is left alone so it hydrates without a mismatch.
 */
export default function Template({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  // Full-screen routes skip it: the transform/filter would make their fixed canvas size to this wrapper
  const [animate] = useState(() => typeof window !== 'undefined' && hasMounted && !isImmersive(pathname))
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
