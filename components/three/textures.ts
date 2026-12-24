import * as THREE from 'three'

export const ACCENT = {
  cyan: '#22d3ee',
  cyanSoft: '#a5f3fc',
  violet: '#a78bfa',
  ink: '#e5f6ff'
}

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  draw(ctx, size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

let glow: THREE.Texture | null = null

/** Soft radial sprite used for glowing nodes, motes and halos. */
export function getGlowTexture() {
  if (!glow) {
    glow = canvasTexture(128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
      g.addColorStop(0, 'rgba(255,255,255,1)')
      g.addColorStop(0.25, 'rgba(255,255,255,0.55)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 128, 128)
    })
  }
  return glow
}

/** Outer HUD ring: segmented arcs + tick marks, like a targeting reticle. */
export function makeReticleTexture() {
  return canvasTexture(1024, (ctx, s) => {
    ctx.translate(s / 2, s / 2)
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(0, 0, 480, 0, Math.PI * 2)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(255,255,255,0.95)'
    ctx.lineWidth = 9
    const segments: Array<[number, number]> = [
      [0, 70],
      [100, 150],
      [180, 262],
      [292, 334]
    ]
    for (const [a, b] of segments) {
      ctx.beginPath()
      ctx.arc(0, 0, 452, (a * Math.PI) / 180, (b * Math.PI) / 180)
      ctx.stroke()
    }

    for (let deg = 0; deg < 360; deg += 5) {
      const long = deg % 30 === 0
      const r0 = long ? 404 : 414
      const a = (deg * Math.PI) / 180
      ctx.strokeStyle = long ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.45)'
      ctx.lineWidth = long ? 4 : 2
      ctx.beginPath()
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0)
      ctx.lineTo(Math.cos(a) * 428, Math.sin(a) * 428)
      ctx.stroke()
    }
  })
}

/** Inner HUD ring: text running around a dotted circle. */
export function makeTextRingTexture(label: string) {
  return canvasTexture(1024, (ctx, s) => {
    ctx.translate(s / 2, s / 2)
    ctx.fillStyle = 'rgba(255,255,255,0.8)'
    for (let deg = 0; deg < 360; deg += 4) {
      const a = (deg * Math.PI) / 180
      ctx.beginPath()
      ctx.arc(Math.cos(a) * 300, Math.sin(a) * 300, 3, 0, Math.PI * 2)
      ctx.fill()
    }

    const text = `${label} • `.repeat(2).toUpperCase()
    ctx.font = '600 34px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    const step = (Math.PI * 2) / text.length
    for (let i = 0; i < text.length; i++) {
      ctx.save()
      ctx.rotate(i * step)
      ctx.translate(0, -352)
      ctx.fillText(text[i], 0, 0)
      ctx.restore()
    }
  })
}

/** Text rendered to a canvas for use on a sprite; `aspect` = width / height. */
export function makeLabelTexture(
  text: string,
  {
    family,
    size,
    weight = 600,
    color = '#ffffff',
    tracking = 0
  }: { family: string; size: number; weight?: number; color?: string; tracking?: number }
) {
  const c = document.createElement('canvas')
  const ctx = c.getContext('2d')!
  const font = `${weight} ${size}px ${family}`
  const applyFont = () => {
    ctx.font = font
    if (tracking) (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${tracking}px`
  }
  applyFont()
  const pad = Math.ceil(size * 0.5)
  c.width = Math.ceil(ctx.measureText(text).width) + pad * 2
  c.height = Math.ceil(size * 1.6)
  applyFont()
  ctx.textBaseline = 'middle'
  ctx.shadowColor = 'rgba(0,0,0,0.9)'
  ctx.shadowBlur = size * 0.35
  ctx.fillStyle = color
  ctx.fillText(text, pad, c.height / 2 + size * 0.04)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return { texture: t, aspect: c.width / c.height }
}
