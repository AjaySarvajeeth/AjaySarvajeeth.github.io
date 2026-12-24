'use client'

import { useEffect, useRef, useState } from 'react'
import { afterBoot } from '@/components/boot/store'

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<>/[]{}=+*#%'

/** "Decrypts" its text from random glyphs, left to right, the first time it scrolls into view. */
export function DecodeText({ text, delay = 0, className }: { text: string; delay?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [output, setOutput] = useState(text)

  useEffect(() => {
    const el = ref.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    let timer = 0
    let cancelBoot = () => {}

    const run = () => {
      const start = performance.now()
      const duration = 450 + text.length * 45
      let last = 0
      const tick = (now: number) => {
        const p = Math.min(1, (now - start) / duration)
        // Re-roll glyphs ~20×/s so the scramble reads as text rather than flicker
        if (p < 1 && now - last < 50) {
          raf = requestAnimationFrame(tick)
          return
        }
        last = now
        const resolved = Math.floor(p * text.length)
        let next = ''
        for (let i = 0; i < text.length; i++) {
          const ch = text[i]
          next += i < resolved || ch === ' ' ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]
        }
        setOutput(next)
        if (p < 1) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }

    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        io.disconnect()
        // Above-the-fold text would otherwise decode behind the boot overlay
        cancelBoot = afterBoot(() => {
          timer = window.setTimeout(run, delay)
        })
      },
      { threshold: 0.5 }
    )
    io.observe(el)
    return () => {
      io.disconnect()
      cancelBoot()
      cancelAnimationFrame(raf)
      window.clearTimeout(timer)
      // Don't leave half-scrambled text behind if the effect is torn down mid-animation
      setOutput(text)
    }
  }, [text, delay])

  return (
    <span ref={ref} className={className}>
      {output}
    </span>
  )
}
