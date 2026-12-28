import type { Vec3 } from './store'

/** Shared input state, written by DOM listeners / the joystick and read by the player every physics step. */
export const input = {
  keys: new Set<string>(),
  /** Virtual joystick (touch), x right / y forward, length ≤ 1 */
  stick: { x: 0, y: 0 },
  /** Click-to-move destination; `then` opens an interactable on arrival */
  target: null as null | { pos: Vec3; run: boolean; then?: string },
  interact: false,
  wave: false,
  jump: false
}

const MOVE: Record<string, [number, number]> = {
  KeyW: [0, 1],
  ArrowUp: [0, 1],
  KeyS: [0, -1],
  ArrowDown: [0, -1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0]
}

function typing(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
}

/** Movement wish in camera space: x right, y forward, plus whether to run. */
export function moveWish() {
  let x = 0
  let y = 0
  input.keys.forEach((k) => {
    const m = MOVE[k]
    if (m) {
      x += m[0]
      y += m[1]
    }
  })
  const len = Math.hypot(x, y)
  if (len > 0) return { x: x / len, y: y / len, run: input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') }
  const s = Math.hypot(input.stick.x, input.stick.y)
  if (s > 0.12) return { x: input.stick.x, y: input.stick.y, run: s > 0.88 }
  return null
}

export function bindKeyboard(handlers: { onEscape: () => void; onHelp: () => void; onHologram: () => void; onBoard: () => void; onAny: () => void }) {
  const down = (e: KeyboardEvent) => {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return
    if (MOVE[e.code]) {
      input.target = null
      e.preventDefault()
    }
    input.keys.add(e.code)
    if (e.repeat) return
    if (e.code !== 'Escape') handlers.onAny()
    if (e.code === 'Space') {
      // Leave Space alone on focused buttons and links (keyboard activation)
      if ((e.target as HTMLElement | null)?.closest?.('button, a')) return
      e.preventDefault()
      input.jump = true
    } else if (e.code === 'KeyE' || e.code === 'Enter') input.interact = true
    else if (e.code === 'KeyF') input.wave = true
    else if (e.code === 'Escape') handlers.onEscape()
    else if (e.code === 'KeyH' || e.key === '?') handlers.onHelp()
    else if (e.code === 'KeyG') handlers.onHologram()
    else if (e.code === 'KeyB') handlers.onBoard()
  }
  const up = (e: KeyboardEvent) => input.keys.delete(e.code)
  const clear = () => input.keys.clear()
  window.addEventListener('keydown', down)
  window.addEventListener('keyup', up)
  window.addEventListener('blur', clear)
  return () => {
    window.removeEventListener('keydown', down)
    window.removeEventListener('keyup', up)
    window.removeEventListener('blur', clear)
    clear()
  }
}
