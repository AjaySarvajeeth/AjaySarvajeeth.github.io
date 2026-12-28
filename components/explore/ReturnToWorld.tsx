'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { CASE_FROM_WORLD_KEY } from './keys'

/** On a case study opened from explore mode: a way back to the same spot on the island. */
export function ReturnToWorld({ slug, className }: { slug: string; className?: string }) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    try {
      setShow(sessionStorage.getItem(CASE_FROM_WORLD_KEY) === slug)
    } catch {}
  }, [slug])
  if (!show) return null
  return (
    <Link href="/explore" className={className}>
      <span aria-hidden="true">←</span> Back to the 3D world
    </Link>
  )
}
