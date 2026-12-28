'use client'

import { Volume2, VolumeX } from 'lucide-react'
import { useEffect, useSyncExternalStore } from 'react'
import { cn } from '@/lib/cn'
import { sound } from './engine'

/** Navbar sound switch. Also restores the saved choice and adds soft UI ticks while sound is on. */
export function SoundToggle({ className }: { className?: string }) {
  const on = useSyncExternalStore(sound.subscribe, sound.isEnabled, () => false)

  useEffect(() => sound.init(), [])

  useEffect(() => {
    if (!on) return
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.('a, button')
      if (el && !el.hasAttribute('data-sound-skip')) sound.play('tick')
    }
    window.addEventListener('click', onClick, true)
    return () => window.removeEventListener('click', onClick, true)
  }, [on])

  return (
    <button
      type="button"
      data-sound-skip
      onClick={() => sound.setEnabled(!on)}
      aria-pressed={on}
      aria-label={on ? 'Turn sound off' : 'Turn sound on'}
      title={on ? 'Sound on' : 'Sound off'}
      className={cn(
        'group relative inline-flex h-9 w-9 items-center justify-center rounded-xl ring-1 transition',
        on ? 'bg-cyan-300/10 text-cyan-200 ring-cyan-300/40' : 'bg-white/5 text-white/60 ring-white/15 hover:text-white',
        className
      )}
    >
      {on ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
      {on ? (
        <span aria-hidden="true" className="absolute -bottom-1 left-1/2 flex h-1.5 -translate-x-1/2 items-end gap-px">
          {[0, 1, 2].map((i) => (
            <span key={i} className="sound-bar w-px bg-cyan-300" style={{ animationDelay: `${i * 0.15}s` }} />
          ))}
        </span>
      ) : null}
    </button>
  )
}
