'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { cn } from '@/lib/cn'

// Root-relative so the links also work from /projects/<slug> pages
const nav = [
  { label: 'About', href: '/#about' },
  { label: 'Projects', href: '/#projects' },
  { label: 'Stack', href: '/#stack' },
  { label: 'Certifications', href: '/#certifications' },
  { label: 'Contact', href: '/#contact' }
]

export function Navbar(props: { name: string }) {
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header
      className={cn(
        'sticky top-0 z-50 border-b border-white/10 backdrop-blur transition-colors duration-500',
        scrolled ? 'bg-black/50' : 'bg-black/15'
      )}
    >
      {/* Glowing scan line that appears once the page is scrolled */}
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-x-0 -bottom-px h-px bg-gradient-to-r from-transparent via-cyan-300/70 to-transparent transition-opacity duration-700',
          scrolled ? 'opacity-100' : 'opacity-0'
        )}
      />
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-4">
        <Link href="/" className="group inline-flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15 transition group-hover:ring-cyan-300/50 group-hover:shadow-[0_0_16px_rgba(34,211,238,0.35)]">
            <span className="text-sm font-semibold">AI</span>
          </span>
          <span className="text-sm font-medium tracking-tight text-white/90 group-hover:text-white">
            {props.name}
          </span>
        </Link>

        <nav className="hidden items-center gap-6 md:flex">
          {nav.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="relative text-sm text-white/70 transition hover:text-white after:absolute after:-bottom-1 after:left-0 after:h-px after:w-full after:origin-left after:scale-x-0 after:bg-gradient-to-r after:from-cyan-300 after:to-violet-300 after:transition-transform after:duration-300 hover:after:scale-x-100"
            >
              {item.label}
            </a>
          ))}
          <a
            href="/resume.pdf"
            className="rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/15 transition hover:bg-white/15 hover:ring-cyan-300/40 hover:shadow-[0_0_18px_-4px_rgba(34,211,238,0.6)]"
          >
            Download resume
          </a>
        </nav>

        <div className="md:hidden">
          <a
            href="/#projects"
            className="rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/15"
          >
            Explore
          </a>
        </div>
      </div>
    </header>
  )
}
