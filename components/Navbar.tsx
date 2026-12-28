'use client'

import { Menu, X } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { isImmersive } from '@/lib/routes'
import { useEffect, useState } from 'react'
import { SoundToggle } from '@/components/sound/SoundToggle'
import { cn } from '@/lib/cn'

// Root-relative so the links also work from /projects/<slug> pages
const nav = [
  { label: 'About', href: '/#about' },
  { label: 'Projects', href: '/#projects' },
  { label: 'Stack', href: '/#stack' },
  { label: 'Experience', href: '/#experience' },
  { label: 'Contact', href: '/#contact' }
]

export function Navbar(props: { name: string }) {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const pathname = usePathname()

  useEffect(() => setOpen(false), [pathname])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  if (isImmersive(pathname)) return null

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
      <div className="site-container flex items-center justify-between py-4">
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
            <Link
              key={item.href}
              href={item.href}
              className="relative text-sm text-white/70 transition hover:text-white after:absolute after:-bottom-1 after:left-0 after:h-px after:w-full after:origin-left after:scale-x-0 after:bg-gradient-to-r after:from-cyan-300 after:to-violet-300 after:transition-transform after:duration-300 hover:after:scale-x-100"
            >
              {item.label}
            </Link>
          ))}
          <Link
            href="/explore"
            className="inline-flex items-center gap-2 text-sm text-cyan-100/90 transition hover:text-white"
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full rounded-full bg-cyan-300 opacity-60 motion-safe:animate-ping" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-300" />
            </span>
            Explore 3D
          </Link>
          <SoundToggle />
          <a
            href="/resume.pdf"
            className="rounded-xl bg-white/10 px-3 py-2 text-sm text-white ring-1 ring-white/15 transition hover:bg-white/15 hover:ring-cyan-300/40 hover:shadow-[0_0_18px_-4px_rgba(34,211,238,0.6)]"
          >
            Download resume
          </a>
        </nav>

        <div className="flex items-center gap-2 md:hidden">
          <SoundToggle />
          <button
          type="button"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((o) => !o)}
          className="inline-flex items-center justify-center rounded-xl bg-white/10 p-2 text-white ring-1 ring-white/15"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      <nav
        id="mobile-nav"
        hidden={!open}
        className="border-t border-white/10 bg-black/85 backdrop-blur md:hidden"
      >
        <div className="site-container flex flex-col py-3">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="rounded-lg px-2 py-3 text-sm text-white/80 transition hover:bg-white/5 hover:text-white"
            >
              {item.label}
            </Link>
          ))}
          <Link
            href="/explore"
            onClick={() => setOpen(false)}
            className="rounded-lg px-2 py-3 text-sm text-cyan-100 transition hover:bg-white/5"
          >
            Explore in 3D ✦
          </Link>
          <a
            href="/resume.pdf"
            onClick={() => setOpen(false)}
            className="mt-2 rounded-xl bg-white/10 px-3 py-3 text-center text-sm text-white ring-1 ring-white/15"
          >
            Download resume
          </a>
        </div>
      </nav>
    </header>
  )
}
