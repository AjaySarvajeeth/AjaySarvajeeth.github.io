import * as THREE from 'three'

export const ACCENT = {
  cyan: '#22d3ee',
  cyanSoft: '#a5f3fc',
  violet: '#a78bfa',
  ink: '#e5f6ff'
}

const SANS = '600 {size}px "Space Grotesk", ui-sans-serif, system-ui, sans-serif'
const MONO = '500 {size}px ui-monospace, SFMono-Regular, Menlo, monospace'
const font = (tpl: string, size: number) => tpl.replace('{size}', String(size))

let glow: THREE.Texture | null = null

/** Soft radial sprite used for glowing nodes, pulses and halos. */
export function getGlowTexture() {
  if (glow) return glow
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  glow = new THREE.CanvasTexture(c)
  glow.colorSpace = THREE.SRGBColorSpace
  return glow
}

/** Dashed circle texture for the rotating pedestal ring. */
export function makeDashedRingTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const ctx = c.getContext('2d')!
  ctx.translate(256, 256)
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'
  ctx.lineWidth = 6
  const dashes = 48
  for (let i = 0; i < dashes; i++) {
    const a0 = (i / dashes) * Math.PI * 2
    ctx.beginPath()
    ctx.arc(0, 0, 236, a0, a0 + (Math.PI * 2) / dashes / 2.2)
    ctx.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

type PanelPainter = (ctx: CanvasRenderingContext2D, w: number, h: number) => void

/** Glassy "hologram" card; content is painted by the caller. Text is sized for ~200px on screen. */
export function makePanelTexture(title: string, accent: string, paint: PanelPainter, aspect = 1.55) {
  const w = 1024
  const h = Math.round(w / aspect)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!

  const pad = 18
  roundRect(ctx, pad, pad, w - pad * 2, h - pad * 2, 44)
  const bg = ctx.createLinearGradient(0, 0, w, h)
  bg.addColorStop(0, 'rgba(10,22,38,0.82)')
  bg.addColorStop(1, 'rgba(14,10,34,0.78)')
  ctx.fillStyle = bg
  ctx.fill()
  ctx.save()
  ctx.shadowColor = accent
  ctx.shadowBlur = 24
  ctx.strokeStyle = accent
  ctx.lineWidth = 5
  ctx.stroke()
  ctx.restore()

  // header
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.arc(84, 92, 14, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = ACCENT.ink
  ctx.font = font(SANS, 58)
  ctx.textBaseline = 'middle'
  ctx.fillText(title, 116, 94)

  paint(ctx, w, h)

  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, active: boolean, accent: string) {
  ctx.font = font(MONO, 40)
  const tw = ctx.measureText(label).width
  const w = tw + 48
  roundRect(ctx, x, y - 34, w, 68, 34)
  ctx.fillStyle = active ? accent : 'rgba(255,255,255,0.08)'
  ctx.fill()
  ctx.strokeStyle = active ? accent : 'rgba(255,255,255,0.35)'
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.fillStyle = active ? '#04121c' : ACCENT.ink
  ctx.textBaseline = 'middle'
  ctx.fillText(label, x + 24, y + 2)
  return w
}

function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, len: number) {
  ctx.strokeStyle = 'rgba(229,246,255,0.6)'
  ctx.fillStyle = 'rgba(229,246,255,0.6)'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x + len - 12, y)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(x + len, y)
  ctx.lineTo(x + len - 16, y - 10)
  ctx.lineTo(x + len - 16, y + 10)
  ctx.closePath()
  ctx.fill()
}

function metric(ctx: CanvasRenderingContext2D, x: number, y: number, value: string, label: string, accent: string) {
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = accent
  ctx.font = font(SANS, 92)
  ctx.fillText(value, x, y)
  const vw = ctx.measureText(value).width
  ctx.fillStyle = 'rgba(229,246,255,0.7)'
  ctx.font = font(SANS, 40)
  ctx.fillText(label, x + vw + 22, y - 6)
}

/** Azure disk-resize agent: deterministic LangGraph state machine. */
export function agentPanel() {
  return makePanelTexture('LangGraph agent', ACCENT.cyan, (ctx, w, h) => {
    let x = 70
    const y = 250
    x += pill(ctx, x, y, 'ASK', false, ACCENT.cyan) + 10
    arrow(ctx, x, y, 50)
    x += 60
    x += pill(ctx, x, y, 'CONFIRM', false, ACCENT.cyan) + 10
    arrow(ctx, x, y, 50)
    x += 60
    pill(ctx, x, y, 'EXECUTE', true, ACCENT.cyan)

    ctx.font = font(MONO, 38)
    ctx.textBaseline = 'middle'
    ;['disk_resize', 'fs_expand_ntfs', 'validate_disk'].forEach((step, i) => {
      const sy = 360 + i * 58
      ctx.fillStyle = ACCENT.cyan
      ctx.fillText('✓', 78, sy)
      ctx.fillStyle = 'rgba(229,246,255,0.78)'
      ctx.fillText(step, 128, sy)
    })
    metric(ctx, 70, h - 70, '13h', 'saved / week', ACCENT.cyanSoft)
  })
}

/** Fraud detection: ROC curve + headline metric. */
export function fraudPanel() {
  return makePanelTexture('XGBoost · fraud', ACCENT.violet, (ctx, w, h) => {
    const x0 = 80
    const y0 = h - 70
    const size = 330
    ctx.strokeStyle = 'rgba(229,246,255,0.35)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(x0, y0 - size)
    ctx.lineTo(x0, y0)
    ctx.lineTo(x0 + size, y0)
    ctx.stroke()
    ctx.setLineDash([10, 10])
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x0 + size, y0 - size)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.save()
    ctx.shadowColor = ACCENT.violet
    ctx.shadowBlur = 18
    ctx.strokeStyle = ACCENT.violet
    ctx.lineWidth = 8
    ctx.beginPath()
    for (let i = 0; i <= 40; i++) {
      const fpr = i / 40
      const tpr = 1 - Math.pow(1 - fpr, 4.2)
      const px = x0 + fpr * size
      const py = y0 - tpr * size
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.stroke()
    ctx.restore()

    const mx = x0 + size + 70
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = 'rgba(229,246,255,0.7)'
    ctx.font = font(SANS, 40)
    ctx.fillText('ROC-AUC', mx, y0 - size + 60)
    ctx.fillStyle = '#ddd6fe'
    ctx.font = font(SANS, 120)
    ctx.fillText('0.87', mx, y0 - size + 190)
    ctx.fillStyle = 'rgba(229,246,255,0.7)'
    ctx.font = font(SANS, 40)
    ctx.fillText('recall-first', mx, y0 - 20)
  })
}

/** Offline RAG: document → vectors → local LLaMA. */
export function ragPanel() {
  return makePanelTexture('Offline RAG', ACCENT.cyan, (ctx, w, h) => {
    const y = 270
    let x = 70
    x += pill(ctx, x, y, 'docs', false, ACCENT.cyan) + 10
    arrow(ctx, x, y, 44)
    x += 54
    x += pill(ctx, x, y, 'FAISS', false, ACCENT.cyan) + 10
    arrow(ctx, x, y, 44)
    x += 54
    pill(ctx, x, y, 'LLaMA', true, ACCENT.cyan)

    ctx.font = font(MONO, 36)
    ctx.textBaseline = 'middle'
    ctx.fillStyle = 'rgba(229,246,255,0.75)'
    ctx.fillText('answer + [source.pdf · p.4]', 74, 380)
    metric(ctx, 70, h - 70, '100%', 'local · private', ACCENT.cyanSoft)
  })
}
