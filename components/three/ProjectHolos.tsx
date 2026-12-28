'use client'

import { useFrame, useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { projectStore } from '@/components/projects/store'
import { projects, type Project } from '@/data/projects'
import { flightProgress, startFlight } from './flight'
import { fontFamilies, useFontsReady } from './fonts'
import { isUiTarget } from './pointer'
import { ACCENT, getGlowTexture } from './textures'
import { PANELS_POS, world } from './world'

const W = 1024
const H = 640
const PANEL_W = 1.6
const PANEL_H = 1.0
const SPACING = 1.95
const COMPACT_SPACING = 1.75
const ADVANCE_S = 4.5
export const VIDEO_FPS = 24
const N = projects.length

export type Fonts = { sans: string; mono: string }
type Ctx = CanvasRenderingContext2D & { letterSpacing?: string }

/** Wraps an index offset into [-N/2, N/2) so the carousel always turns the short way round. */
const wrap = (o: number) => ((((o + N / 2) % N) + N) % N) - N / 2

function drawCover(ctx: Ctx, src: CanvasImageSource, sw: number, sh: number, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / sw, h / sh)
  const dw = sw * s
  const dh = sh * s
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 14)
  ctx.clip()
  // Top-aligned: screenshots and demos keep their header in view
  ctx.drawImage(src, x + (w - dw) / 2, y, dw, dh)
  ctx.restore()
}

function drawPipeline(ctx: Ctx, steps: string[], f: Fonts, x: number, y: number, w: number, h: number) {
  const cols = 3
  const rows = Math.ceil(steps.length / cols)
  const gapX = 56
  const gapY = 64
  const bw = (w - 64 - gapX * (cols - 1)) / cols
  const bh = Math.min(110, (h - 64 - gapY * (rows - 1)) / rows)
  const top = y + (h - (bh * rows + gapY * (rows - 1))) / 2
  const cyan = new THREE.Color(ACCENT.cyan)
  const violet = new THREE.Color(ACCENT.violet)
  // Snake order: left→right on the first row, right→left on the next
  const boxes = steps.map((label, i) => {
    const r = Math.floor(i / cols)
    const c = r % 2 ? cols - 1 - (i % cols) : i % cols
    return { label, i, bx: x + 32 + c * (bw + gapX), by: top + r * (bh + gapY) }
  })
  ctx.lineWidth = 3
  boxes.forEach((b, k) => {
    const next = boxes[k + 1]
    if (!next) return
    ctx.strokeStyle = 'rgba(165,243,252,0.55)'
    ctx.fillStyle = 'rgba(165,243,252,0.8)'
    const sameRow = Math.abs(next.by - b.by) < 1
    const [x0, y0, x1, y1] = sameRow
      ? next.bx > b.bx
        ? [b.bx + bw, b.by + bh / 2, next.bx, next.by + bh / 2]
        : [b.bx, b.by + bh / 2, next.bx + bw, next.by + bh / 2]
      : [b.bx + bw / 2, b.by + bh, next.bx + bw / 2, next.by]
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.stroke()
    const a = Math.atan2(y1 - y0, x1 - x0)
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x1 - 14 * Math.cos(a - 0.45), y1 - 14 * Math.sin(a - 0.45))
    ctx.lineTo(x1 - 14 * Math.cos(a + 0.45), y1 - 14 * Math.sin(a + 0.45))
    ctx.fill()
  })
  boxes.forEach((b) => {
    const col = cyan.clone().lerp(violet, b.i / Math.max(1, steps.length - 1))
    const css = `rgb(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)})`
    ctx.fillStyle = 'rgba(8,16,28,0.95)'
    ctx.beginPath()
    ctx.roundRect(b.bx, b.by, bw, bh, 16)
    ctx.fill()
    ctx.strokeStyle = css
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.fillStyle = css
    ctx.font = `600 18px ${f.mono}`
    ctx.letterSpacing = '3px'
    ctx.textAlign = 'left'
    ctx.fillText(String(b.i + 1).padStart(2, '0'), b.bx + 16, b.by + 30)
    ctx.letterSpacing = '0px'
    ctx.fillStyle = '#e5f6ff'
    ctx.font = `500 26px ${f.sans}`
    ctx.textAlign = 'center'
    ctx.fillText(b.label, b.bx + bw / 2, b.by + bh / 2 + 22, bw - 24)
  })
  ctx.textAlign = 'left'
}

function drawStat(ctx: Ctx, value: string, label: string, f: Fonts, x: number, y: number, w: number, h: number) {
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 14)
  ctx.clip()
  ctx.strokeStyle = 'rgba(34,211,238,0.12)'
  ctx.lineWidth = 1
  for (let gx = x; gx < x + w; gx += 32) {
    ctx.beginPath()
    ctx.moveTo(gx, y)
    ctx.lineTo(gx, y + h)
    ctx.stroke()
  }
  for (let gy = y; gy < y + h; gy += 32) {
    ctx.beginPath()
    ctx.moveTo(x, gy)
    ctx.lineTo(x + w, gy)
    ctx.stroke()
  }
  ctx.restore()
  const g = ctx.createLinearGradient(x + w * 0.3, 0, x + w * 0.7, 0)
  g.addColorStop(0, '#ffffff')
  g.addColorStop(0.5, ACCENT.cyanSoft)
  g.addColorStop(1, ACCENT.violet)
  ctx.fillStyle = g
  ctx.font = `600 120px ${f.mono}`
  ctx.textAlign = 'center'
  ctx.fillText(value, x + w / 2, y + h / 2 + 30)
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.font = `500 22px ${f.mono}`
  ctx.letterSpacing = '5px'
  ctx.fillText(label.toUpperCase(), x + w / 2, y + h / 2 + 90, w - 60)
  ctx.letterSpacing = '0px'
  ctx.textAlign = 'left'
}

/** Renders one project's hologram screen: HUD frame, title, media and headline impact. */
function drawPanel(ctx: Ctx, p: Project, index: number, f: Fonts, media: CanvasImageSource | null, mw: number, mh: number) {
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, 'rgba(10,22,38,0.95)')
  bg.addColorStop(1, 'rgba(4,8,16,0.95)')
  ctx.fillStyle = bg
  ctx.beginPath()
  ctx.roundRect(4, 4, W - 8, H - 8, 26)
  ctx.fill()
  ctx.strokeStyle = 'rgba(34,211,238,0.55)'
  ctx.lineWidth = 3
  ctx.stroke()

  // HUD corner brackets
  ctx.strokeStyle = ACCENT.cyanSoft
  ctx.lineWidth = 6
  const L = 46
  const m = 12
  for (const [cx, cy, dx, dy] of [
    [m, m, 1, 1],
    [W - m, m, -1, 1],
    [m, H - m, 1, -1],
    [W - m, H - m, -1, -1]
  ]) {
    ctx.beginPath()
    ctx.moveTo(cx, cy + dy * L)
    ctx.lineTo(cx, cy)
    ctx.lineTo(cx + dx * L, cy)
    ctx.stroke()
  }

  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = 'rgba(34,211,238,0.9)'
  ctx.font = `600 22px ${f.mono}`
  ctx.letterSpacing = '4px'
  ctx.fillText(`${String(index + 1).padStart(2, '0')} // CASE FILE`, 40, 54)
  ctx.textAlign = 'right'
  ctx.fillText('OPEN ↗', W - 40, 54)
  ctx.textAlign = 'left'
  ctx.letterSpacing = '0px'
  ctx.fillStyle = '#ffffff'
  ctx.font = `600 40px ${f.sans}`
  ctx.fillText(p.title, 40, 104, W - 80)

  const x = 40
  const y = 126
  const w = W - 80
  const h = 400
  ctx.fillStyle = 'rgba(0,0,0,0.55)'
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 14)
  ctx.fill()
  if (media && mw && mh) drawCover(ctx, media, mw, mh, x, y, w, h)
  else if (p.holo?.pipeline) drawPipeline(ctx, p.holo.pipeline, f, x, y, w, h)
  else if (p.highlight) drawStat(ctx, p.highlight.value, p.highlight.label, f, x, y, w, h)
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 14)
  ctx.stroke()

  ctx.fillStyle = 'rgba(165,243,252,0.92)'
  ctx.font = `500 25px ${f.mono}`
  ctx.fillText(`▸ ${p.impact[0] ?? p.tagline}`, 40, 584, W - 80)
}

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const fragmentShader = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uTint;
uniform float uTime;
uniform float uVis;
uniform float uFocus;
uniform float uFlash;
uniform float uFade;
uniform float uSeed;
varying vec2 vUv;
void main() {
  // materializes bottom → top behind a bright scan edge
  float d = uVis * 1.25 - 0.12 - vUv.y;
  if (d < 0.0) discard;
  vec4 tex = texture2D(uMap, vUv);
  float edge = smoothstep(0.07, 0.0, d);
  float scan = 0.9 + 0.1 * sin(vUv.y * 640.0);
  float sweep = smoothstep(0.04, 0.0, abs(fract(uTime * 0.16 + uSeed) - vUv.y)) * 0.1;
  float flicker = 0.97 + 0.03 * sin(uTime * 41.0 + uSeed * 20.0);
  // Content peaks below the bloom threshold, so bright screenshots don't blow out; only the scan
  // edge, sweep and flash glow
  vec3 col = tex.rgb * scan * flicker * (0.5 + 0.36 * uFocus);
  col += uTint * (sweep + edge * 2.5) * tex.a;
  col = mix(col, vec3(0.75, 1.0, 1.0) * 2.2, uFlash);
  float a = tex.a * (0.5 + 0.48 * uFocus);
  a = max(a, edge * tex.a);
  a = mix(a, 1.0, uFlash * tex.a) * uFade;
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}`

export type Panel = {
  project: Project
  canvas: HTMLCanvasElement
  ctx: Ctx
  texture: THREE.CanvasTexture
  material: THREE.ShaderMaterial
  image: HTMLImageElement | null
  video: HTMLVideoElement | null
  focus: number
  fade: number
  lastDraw: number
}

export function makePanel(project: Project, i: number, playVideo: boolean): Panel {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d') as Ctx
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  const video = playVideo && project.video ? document.createElement('video') : null
  if (video && project.video) {
    video.src = project.video.preview
    video.muted = true
    video.loop = true
    video.playsInline = true
    video.preload = 'auto'
    // Re-uploading mipmaps for every video frame is wasted work
    texture.generateMipmaps = false
    texture.minFilter = THREE.LinearFilter
  }
  const imageSrc = project.video?.poster ?? project.holo?.image
  const image = imageSrc ? new Image() : null
  if (image && imageSrc) image.src = imageSrc
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uMap: { value: texture },
      uTint: { value: new THREE.Color(ACCENT.cyan) },
      uTime: { value: 0 },
      uVis: { value: 0 },
      uFocus: { value: 0 },
      uFlash: { value: 0 },
      uFade: { value: 1 },
      uSeed: { value: i * 0.27 }
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  })
  return { project, canvas, ctx, texture, material, image, video, focus: 0, fade: 0, lastDraw: 0 }
}

export function redraw(panel: Panel, i: number, fonts: Fonts) {
  const { video, image } = panel
  if (video && video.readyState >= 2) drawPanel(panel.ctx, panel.project, i, fonts, video, video.videoWidth, video.videoHeight)
  else if (image?.complete && image.naturalWidth)
    drawPanel(panel.ctx, panel.project, i, fonts, image, image.naturalWidth, image.naturalHeight)
  else drawPanel(panel.ctx, panel.project, i, fonts, null, 0, 0)
  panel.texture.needsUpdate = true
}

/**
 * Hologram screens for each project, in a coverflow carousel under the Projects heading. Synced with
 * the HTML cards through `projectStore`; clicking the front screen dives the camera into it.
 */
export function ProjectHolos({ animate, lite }: { animate: boolean; lite: boolean }) {
  const invalidate = useThree((s) => s.invalidate)
  const fontsReady = useFontsReady()
  const glow = useMemo(getGlowTexture, [])
  // Lite tier shows the video's poster: decoding and re-uploading video frames is the costly part
  const panels = useMemo(() => projects.map((p, i) => makePanel(p, i, animate && !lite)), [animate, lite])
  const fonts = useMemo(() => (fontsReady ? fontFamilies() : null), [fontsReady])
  const meshes = useRef<Array<THREE.Mesh | null>>([])
  const group = useRef<THREE.Group>(null)
  const halo = useRef<THREE.Sprite>(null)
  const state = useRef({ smooth: projectStore.get().active, timer: 0, vis: 0, playing: false })

  useEffect(() => {
    if (!fonts) return
    panels.forEach((panel, i) => {
      redraw(panel, i, fonts)
      if (panel.image && !panel.image.complete) {
        panel.image.onload = () => {
          redraw(panel, i, fonts)
          invalidate()
        }
      }
    })
    invalidate()
  }, [panels, fonts, invalidate])

  useEffect(
    () => () => {
      panels.forEach((p) => {
        p.texture.dispose()
        p.material.dispose()
        if (p.video) {
          p.video.pause()
          p.video.removeAttribute('src')
          p.video.load()
        }
      })
    },
    [panels]
  )

  // Reduced motion renders on demand: redraw when a card hover swaps the front screen
  useEffect(() => projectStore.subscribe(() => invalidate()), [invalidate])
  const haloMaterial = useMemo(
    () =>
      new THREE.SpriteMaterial({
        map: glow,
        color: ACCENT.cyan,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0
      }),
    [glow]
  )
  useEffect(() => () => haloMaterial.dispose(), [haloMaterial])

  useFrame((frame, delta) => {
    const dt = Math.min(delta, 0.05)
    const s = state.current
    const store = projectStore.get()
    const flight = world.flight
    const fp = flightProgress()
    const target = flight ? 1 : world.params.panels
    s.vis = animate ? THREE.MathUtils.damp(s.vis, target, flight ? 10 : 4, dt) : target
    const g = group.current
    if (!g) return
    g.visible = s.vis > 0.01 && !!fonts
    if (!g.visible) {
      if (s.playing) {
        panels.forEach((p) => p.video?.pause())
        s.playing = false
      }
      return
    }

    // Auto-advance while nobody is pointing at a project (never while a case study is open)
    const onCase = world.caseIndex !== null
    if (animate && !flight && !onCase && store.hovered === null && s.vis > 0.5) {
      s.timer += dt
      if (s.timer > ADVANCE_S) {
        s.timer = 0
        projectStore.set({ active: (store.active + 1) % N })
      }
    } else {
      s.timer = 0
    }

    const diff = wrap(store.active - s.smooth)
    s.smooth += animate ? diff * (1 - Math.exp(-(flight ? 9 : 5) * dt)) : diff
    const spacing = world.compact ? COMPACT_SPACING : SPACING
    const t = frame.clock.elapsedTime

    if (animate && !s.playing && s.vis > 0.05) {
      panels.forEach((p) => p.video?.play().catch(() => {}))
      s.playing = true
    }

    panels.forEach((panel, i) => {
      const mesh = meshes.current[i]
      if (!mesh) return
      const o = wrap(i - s.smooth)
      const a = Math.abs(o)
      const sign = Math.sign(o)
      mesh.position.set(sign * (Math.min(a, 1) * spacing + Math.max(0, a - 1) * spacing * 0.7), 0, -Math.min(a, 2) * 0.9)
      mesh.rotation.y = -sign * Math.min(a, 1) * 0.6
      mesh.scale.setScalar(1 - Math.min(a, 2) * 0.08)

      const isFlight = flight?.index === i || world.caseIndex === i
      const front = i === store.active
      const lit = isFlight || store.hovered === i || (front && store.hovered === null)
      panel.focus = animate ? THREE.MathUtils.damp(panel.focus, lit ? 1 : 0, 6, dt) : lit ? 1 : 0
      // Neighbours fade away during a dive and while parked on a case study
      const solo = Math.max(flight ? fp : 0, world.caseBlend)
      panel.fade = (1 - THREE.MathUtils.smoothstep(a, 1.3, 1.85)) * (isFlight ? 1 - world.caseDim : 1 - solo)

      const u = panel.material.uniforms
      u.uTime.value = t
      u.uVis.value = s.vis
      u.uFade.value = panel.fade
      u.uFocus.value = panel.focus
      // A brief cyan flare as the camera passes into the screen
      u.uFlash.value = flight?.index === i ? Math.exp(-Math.pow((fp - 0.8) / 0.09, 2)) * 0.45 : 0
      mesh.visible = panel.fade > 0.01

      if (panel.video && fonts && mesh.visible && t - panel.lastDraw > 1 / VIDEO_FPS && !panel.video.paused) {
        panel.lastDraw = t
        redraw(panel, i, fonts)
      }
    })

    if (halo.current) {
      haloMaterial.opacity = 0.1 * s.vis * (1 - world.caseDim)
      halo.current.position.set(0, 0, -0.6)
    }
  })

  const interactive = (e: ThreeEvent<PointerEvent | MouseEvent>, i: number) =>
    world.caseIndex === null && world.params.panels > 0.6 && !world.flight && panels[i].fade > 0.5 && !isUiTarget(e.nativeEvent)

  return (
    <group ref={group} position={PANELS_POS} visible={false}>
      <sprite ref={halo} material={haloMaterial} scale={[3.4, 2.2, 1]} />
      {panels.map((panel, i) => (
        <mesh
          key={panel.project.slug}
          ref={(el) => {
            meshes.current[i] = el
          }}
          material={panel.material}
          renderOrder={20}
          onPointerOver={(e) => {
            if (!interactive(e, i)) return
            e.stopPropagation()
            projectStore.set({ hovered: i })
            document.body.style.cursor = 'pointer'
          }}
          onPointerOut={() => {
            if (projectStore.get().hovered === i) projectStore.set({ hovered: null })
            document.body.style.cursor = ''
          }}
          onClick={(e) => {
            if (!interactive(e, i)) return
            e.stopPropagation()
            if (projectStore.get().active === i) {
              document.body.style.cursor = ''
              startFlight(panel.project.slug)
            } else projectStore.set({ active: i })
          }}
        >
          <planeGeometry args={[PANEL_W, PANEL_H]} />
        </mesh>
      ))}
    </group>
  )
}
