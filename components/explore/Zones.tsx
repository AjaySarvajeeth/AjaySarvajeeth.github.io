'use client'

import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { profile } from '@/data/profile'
import { projects } from '@/data/projects'
import { skillGroups } from '@/data/skills'
import { fontFamilies, useFontsReady } from '@/components/three/fonts'
import { makePanel, redraw, VIDEO_FPS } from '@/components/three/ProjectHolos'
import { getGlowTexture, makeLabelTexture, makeReticleTexture, makeTextRingTexture } from '@/components/three/textures'
import { sound } from '@/components/sound/engine'
import { input } from './input'
import layout from './layout.json'
import { exploreStore, interactableById, interactables, live } from './store'

type V3 = [number, number, number]
const v3 = (p: number[]) => p as V3

/** Click an object: walk up to it and open it on arrival (or right away when already there). */
export function goTo(id: string, open: (id: string) => void) {
  return (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return
    e.stopPropagation()
    const it = interactableById.get(id)
    if (!it) return
    if (Math.hypot(live.pos.x - it.pos[0], live.pos.z - it.pos[2]) < it.radius) {
      input.target = null
      open(id)
    } else input.target = { pos: it.pos, run: true, then: id }
  }
}

const pointer = {
  onPointerOver: (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    document.body.style.cursor = 'pointer'
  },
  onPointerOut: () => {
    document.body.style.cursor = ''
  }
}

function useLabel(text: string, opts: { mono?: boolean; size?: number; weight?: number; color?: string; tracking?: number }) {
  const ready = useFontsReady()
  const label = useMemo(() => {
    const f = fontFamilies()
    return makeLabelTexture(text, {
      family: opts.mono ? f.mono : f.sans,
      size: opts.size ?? 64,
      weight: opts.weight ?? 600,
      color: opts.color ?? '#ffffff',
      tracking: opts.tracking ?? 0
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, ready, opts.mono, opts.size, opts.weight, opts.color, opts.tracking])
  useEffect(() => () => label.texture.dispose(), [label])
  return label
}

/** Flat text plane (both sides readable) or camera-facing sprite. */
function Label({
  text,
  height,
  position,
  yaw = 0,
  sprite = false,
  mono,
  color,
  opacity = 1,
  tracking
}: {
  text: string
  height: number
  position: V3
  yaw?: number
  sprite?: boolean
  mono?: boolean
  color?: string
  opacity?: number
  tracking?: number
}) {
  const { texture, aspect } = useLabel(text, { mono, color, tracking })
  if (sprite)
    return (
      <sprite position={position} scale={[height * aspect, height, 1]} renderOrder={10}>
        <spriteMaterial map={texture} transparent depthWrite={false} opacity={opacity} />
      </sprite>
    )
  return (
    <group position={position} rotation={[0, yaw, 0]}>
      {[0, Math.PI].map((r) => (
        <mesh key={r} rotation={[0, r, 0]} renderOrder={10}>
          <planeGeometry args={[height * aspect, height]} />
          <meshBasicMaterial map={texture} transparent depthWrite={false} opacity={opacity} />
        </mesh>
      ))}
    </group>
  )
}

function Glow({ position, color, scale, opacity = 0.5 }: { position: V3; color: string; scale: number; opacity?: number }) {
  const map = useMemo(getGlowTexture, [])
  return (
    <sprite position={position} scale={[scale, scale, 1]}>
      <spriteMaterial map={map} color={color} transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={opacity} />
    </sprite>
  )
}

// ---------------------------------------------------------------- projects: hologram kiosks
function Kiosks({ lite, onOpen }: { lite: boolean; onOpen: (id: string) => void }) {
  const fontsReady = useFontsReady()
  const panels = useMemo(() => projects.slice(0, layout.kiosks.length).map((p, i) => makePanel(p, i, !lite)), [lite])
  const fonts = useMemo(() => (fontsReady ? fontFamilies() : null), [fontsReady])

  useEffect(() => {
    if (!fonts) return
    panels.forEach((panel, i) => {
      redraw(panel, i, fonts)
      if (panel.image && !panel.image.complete) panel.image.onload = () => redraw(panel, i, fonts)
    })
  }, [panels, fonts])
  useEffect(
    () => () =>
      panels.forEach((p) => {
        p.texture.dispose()
        p.material.dispose()
        if (p.video) {
          p.video.pause()
          p.video.removeAttribute('src')
          p.video.load()
        }
      }),
    [panels]
  )

  useFrame((frame, delta) => {
    const t = frame.clock.elapsedTime
    const near = exploreStore.get().near
    panels.forEach((panel, i) => {
      const k = layout.kiosks[i]
      const d = Math.hypot(live.pos.x - k.pos[0], live.pos.z - k.pos[2])
      const focus = near === `project-${i}` ? 1 : 0.35
      panel.focus = THREE.MathUtils.damp(panel.focus, focus, 5, Math.min(delta, 0.05))
      const u = panel.material.uniforms
      u.uTime.value = t
      u.uVis.value = 1
      u.uFade.value = 1
      u.uFocus.value = panel.focus
      const v = panel.video
      if (v) {
        if (d < 14 && v.paused) v.play().catch(() => {})
        else if (d >= 16 && !v.paused) v.pause()
        if (fonts && !v.paused && t - panel.lastDraw > 1 / VIDEO_FPS) {
          panel.lastDraw = t
          redraw(panel, i, fonts)
        }
      }
    })
  })

  return (
    <>
      {panels.map((panel, i) => {
        const k = layout.kiosks[i]
        return (
          <group key={panel.project.slug} position={v3(k.pos)} rotation={[0, k.yaw, 0]}>
            <mesh
              position={[0, 2.55, -0.2]}
              material={panel.material}
              renderOrder={20}
              onClick={goTo(`project-${i}`, onOpen)}
              {...pointer}
            >
              <planeGeometry args={[2.6, 1.625]} />
            </mesh>
            <Glow position={[0, 2.55, -0.4]} color="#22d3ee" scale={4.2} opacity={0.12} />
          </group>
        )
      })}
    </>
  )
}

// ---------------------------------------------------------------- core
function Core({ onOpen }: { onOpen: (id: string) => void }) {
  const reticle = useMemo(makeReticleTexture, [])
  const textRing = useMemo(() => makeTextRingTexture(`${profile.name} • ${profile.role}`), [])
  const spin = useRef<THREE.Mesh>(null)
  const ring = useRef<THREE.Mesh>(null)
  const orb = useRef<THREE.Mesh>(null)
  useEffect(
    () => () => {
      reticle.dispose()
      textRing.dispose()
    },
    [reticle, textRing]
  )
  useFrame((frame) => {
    const t = frame.clock.elapsedTime
    if (spin.current) spin.current.rotation.z = t * 0.25
    if (ring.current) ring.current.rotation.z = -t * 0.08
    if (orb.current) {
      orb.current.position.y = 5.55 + Math.sin(t * 1.4) * 0.12
      orb.current.scale.setScalar(1 + Math.sin(t * 3) * 0.06)
    }
  })
  return (
    <group onClick={goTo('core', onOpen)} {...pointer}>
      <mesh ref={orb} position={[0, 5.55, 0]}>
        <icosahedronGeometry args={[0.32, 1]} />
        <meshBasicMaterial color={[0.6, 2.6, 3]} wireframe />
      </mesh>
      <Glow position={[0, 5.55, 0]} color="#22d3ee" scale={2.6} opacity={0.55} />
      <mesh ref={spin} position={[0, 5.15, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3.2, 3.2]} />
        <meshBasicMaterial map={reticle} color={[0.4, 1.8, 2.1]} transparent depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={ring} position={[0, 0.452, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[4.2, 4.2]} />
        <meshBasicMaterial map={textRing} color={[0.5, 1.6, 1.8]} transparent depthWrite={false} />
      </mesh>
      <Label text={profile.name.toUpperCase()} height={0.42} position={[0, 6.55, 0]} sprite tracking={6} />
      <Label text={profile.role} height={0.26} position={[0, 6.15, 0]} sprite mono color="#a5f3fc" />
    </group>
  )
}

// ---------------------------------------------------------------- skills garden
function SkillItems({ items, color, center }: { items: string[]; color: string; center: V3 }) {
  const group = useRef<THREE.Group>(null)
  const f = useFontsReady()
  const labels = useMemo(() => {
    const fam = fontFamilies()
    return items.map((t) => makeLabelTexture(t, { family: fam.mono, size: 48, weight: 500, color }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, color, f])
  useEffect(() => () => labels.forEach((l) => l.texture.dispose()), [labels])
  const s = useRef({ vis: 0 })
  useFrame((frame, delta) => {
    const g = group.current
    if (!g) return
    const id = exploreStore.get().near
    const on = id?.startsWith('skill-') && skillGroups[interactableById.get(id)!.index]?.items === items
    s.current.vis = THREE.MathUtils.damp(s.current.vis, on ? 1 : 0, 5, Math.min(delta, 0.05))
    g.visible = s.current.vis > 0.02
    g.rotation.y = frame.clock.elapsedTime * 0.25
    g.scale.setScalar(0.6 + 0.4 * s.current.vis)
    g.children.forEach((c) => (((c as THREE.Sprite).material as THREE.SpriteMaterial).opacity = s.current.vis))
  })
  return (
    <group ref={group} position={center} visible={false}>
      {labels.map((l, i) => {
        const a = (i / labels.length) * Math.PI * 2
        return (
          <sprite key={i} position={[Math.cos(a) * 1.5, 0.9 + (i % 3) * 0.32, Math.sin(a) * 1.5]} scale={[0.2 * l.aspect, 0.2, 1]} renderOrder={12}>
            <spriteMaterial map={l.texture} transparent depthWrite={false} opacity={0} />
          </sprite>
        )
      })}
    </group>
  )
}

function Garden({ onOpen }: { onOpen: (id: string) => void }) {
  const crystals = useRef<Array<THREE.Mesh | null>>([])
  useFrame((frame) => {
    const t = frame.clock.elapsedTime
    crystals.current.forEach((m, i) => {
      if (!m) return
      m.rotation.y = t * 0.5 + i
      m.position.y = 1.35 + Math.sin(t * 1.2 + i) * 0.1
    })
  })
  return (
    <>
      {skillGroups.slice(0, layout.garden.crystals.length).map((g, i) => {
        const p = layout.garden.crystals[i].pos
        const col = new THREE.Color(g.color)
        return (
          <group key={g.id} position={v3(p)} onClick={goTo(`skill-${i}`, onOpen)} {...pointer}>
            <mesh
              ref={(el) => {
                crystals.current[i] = el
              }}
              scale={[1, 1.7, 1]}
            >
              <octahedronGeometry args={[0.38, 0]} />
              <meshBasicMaterial color={col.clone().multiplyScalar(2.2)} />
            </mesh>
            <Glow position={[0, 1.35, 0]} color={g.color} scale={2.2} opacity={0.4} />
            <Label text={g.name} height={0.3} position={[0, 2.55, 0]} sprite />
            <SkillItems items={g.items} color={g.color} center={[0, 0, 0]} />
          </group>
        )
      })}
    </>
  )
}

// ---------------------------------------------------------------- experience gates
function Gates({ onOpen }: { onOpen: (id: string) => void }) {
  return (
    <>
      {layout.gates.map((g, i) => {
        const it = interactables.find((x) => x.kind === 'job' && x.pos[2] === g.pos[2])
        if (!it) return null
        const job = profile.experience[it.index]
        return (
          <group key={i} position={v3(g.pos)} onClick={goTo(it.id, onOpen)} {...pointer}>
            <Label text={job.role} height={0.34} position={[0, 4.55, 0]} />
            <Label text={`${job.company} · ${job.period}`.toUpperCase()} height={0.17} position={[0, 4.2, 0]} mono color="#5eead4" tracking={2} />
            {job.current ? <Label text="● NOW" height={0.2} position={[0, 5.0, 0]} mono color="#5eead4" tracking={3} /> : null}
            <mesh position={[0, 1.8, 0]} visible={false}>
              <boxGeometry args={[4.4, 3.6, 0.4]} />
            </mesh>
          </group>
        )
      })}
    </>
  )
}

// ---------------------------------------------------------------- certifications
function badgeTexture(name: string, issuer: string, fonts: { sans: string; mono: string }) {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const ctx = c.getContext('2d')! as CanvasRenderingContext2D & { letterSpacing?: string }
  const g = ctx.createRadialGradient(256, 256, 40, 256, 256, 250)
  g.addColorStop(0, 'rgba(60,40,6,0.95)')
  g.addColorStop(1, 'rgba(14,10,4,0.95)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(256, 256, 244, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(251,191,36,0.95)'
  ctx.lineWidth = 10
  ctx.stroke()
  ctx.strokeStyle = 'rgba(251,191,36,0.4)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(256, 256, 214, 0, Math.PI * 2)
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fcd34d'
  ctx.font = `600 30px ${fonts.mono}`
  ctx.letterSpacing = '4px'
  ctx.fillText(issuer.toUpperCase(), 256, 150)
  ctx.letterSpacing = '0px'
  ctx.fillStyle = '#ffffff'
  ctx.font = `600 40px ${fonts.sans}`
  const words = name.split(' ')
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const next = line ? `${line} ${w}` : w
    if (ctx.measureText(next).width > 340 && line) {
      lines.push(line)
      line = w
    } else line = next
  }
  lines.push(line)
  const shown = lines.slice(0, 4)
  shown.forEach((l, i) => ctx.fillText(l, 256, 262 - (shown.length - 1) * 24 + i * 48))
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

const capsuleShader = {
  vertexShader: /* glsl */ `
varying vec3 vN;
varying vec3 vView;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vView = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
  fragmentShader: /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
varying vec3 vN;
varying vec3 vView;
varying vec2 vUv;
void main() {
  float fres = pow(1.0 - abs(dot(normalize(vN), vView)), 2.5);
  float sweep = smoothstep(0.06, 0.0, abs(fract(uTime * 0.25) - vUv.y)) * 0.6;
  gl_FragColor = vec4(uColor * (1.4 + sweep * 2.0), 0.05 + 0.5 * fres + sweep * 0.25);
}`
}

const beamShader = {
  vertexShader: capsuleShader.vertexShader,
  fragmentShader: /* glsl */ `
uniform vec3 uColor;
uniform float uFade;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(uColor * 2.5, pow(1.0 - vUv.y, 1.5) * uFade * 0.6);
}`
}

// Badges unlocked this visit (first approach plays the flip + beam)
const unlocked = new Set<number>()

/** The Vault: each certification badge sits in a glass capsule; walking up unlocks it with a flip and a beam of light. */
function Certs({ onOpen }: { onOpen: (id: string) => void }) {
  const ready = useFontsReady()
  const textures = useMemo(
    () => profile.certifications.slice(0, layout.podiums.length).map((c) => badgeTexture(c.name, c.issuer, fontFamilies())),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready]
  )
  useEffect(() => () => textures.forEach((t) => t.dispose()), [textures])
  const mats = useMemo(() => {
    const capsule = new THREE.ShaderMaterial({
      ...capsuleShader,
      uniforms: { uColor: { value: new THREE.Color('#fbbf24') }, uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    })
    const beams = textures.map(
      () =>
        new THREE.ShaderMaterial({
          ...beamShader,
          uniforms: { uColor: { value: new THREE.Color('#fbbf24') }, uFade: { value: 0 } },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending
        })
    )
    return { capsule, beams }
  }, [textures])
  useEffect(() => () => (mats.capsule.dispose(), mats.beams.forEach((m) => m.dispose())), [mats])
  const badges = useRef<Array<THREE.Group | null>>([])
  const beams = useRef<Array<THREE.Mesh | null>>([])
  const flips = useRef<number[]>([])
  useFrame((frame) => {
    const t = frame.clock.elapsedTime
    mats.capsule.uniforms.uTime.value = t
    badges.current.forEach((b, i) => {
      if (!b) return
      const p = layout.podiums[i].pos
      if (!unlocked.has(i) && Math.hypot(live.pos.x - p[0], live.pos.z - p[2]) < 2.6 && live.pos.y < 1) {
        unlocked.add(i)
        flips.current[i] = t
        sound.play('unlock')
        if (unlocked.size >= textures.length) exploreStore.unlock('vault')
      }
      const since = t - (flips.current[i] ?? -99)
      const flip = since < 1.2 ? Math.PI * 2 * (1 - Math.pow(1 - since / 1.2, 3)) : 0
      b.rotation.y = layout.podiums[i].yaw + Math.sin(t * 0.6 + i) * 0.5 + flip
      b.position.y = 1.75 + Math.sin(t * 1.1 + i * 0.7) * 0.06 + (since < 1.2 ? Math.sin((since / 1.2) * Math.PI) * 0.25 : 0)
      const beam = beams.current[i]
      const k = since / 2
      if (beam) {
        beam.visible = k < 1
        beam.scale.y = Math.min(1, k * 4)
        mats.beams[i].uniforms.uFade.value = 1 - k
      }
    })
  })
  return (
    <>
      {textures.map((tex, i) => {
        const p = layout.podiums[i]
        return (
          <group key={i} position={[p.pos[0], 0, p.pos[2]]} onClick={goTo(`cert-${i}`, onOpen)} {...pointer}>
            <group
              ref={(el) => {
                badges.current[i] = el
              }}
            >
              {[0, Math.PI].map((r) => (
                <mesh key={r} rotation={[0, r, 0]}>
                  <circleGeometry args={[0.5, 48]} />
                  <meshBasicMaterial map={tex} transparent />
                </mesh>
              ))}
            </group>
            <mesh position={[0, 1.85, 0]} material={mats.capsule}>
              <cylinderGeometry args={[0.72, 0.72, 1.7, 32, 1, true]} />
            </mesh>
            {[1.0, 2.7].map((y) => (
              <mesh key={y} position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.7, 0.76, 48]} />
                <meshBasicMaterial color={[2.2, 1.5, 0.3]} side={THREE.DoubleSide} />
              </mesh>
            ))}
            <mesh
              ref={(el) => {
                beams.current[i] = el
              }}
              position={[0, 2.7, 0]}
              material={mats.beams[i]}
              visible={false}
            >
              <cylinderGeometry args={[0.18, 0.3, 40, 16, 1, true]} />
            </mesh>
            <Glow position={[0, 1.75, 0]} color="#fbbf24" scale={1.8} opacity={0.25} />
          </group>
        )
      })}
    </>
  )
}

// ---------------------------------------------------------------- contact portal + resume terminal
const portalShader = {
  uniforms: { uTime: { value: 0 } },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float a = atan(p.y, p.x);
  float swirl = sin(a * 5.0 + r * 12.0 - uTime * 2.4) * 0.5 + 0.5;
  float swirl2 = sin(a * 3.0 - r * 9.0 + uTime * 1.7) * 0.5 + 0.5;
  vec3 pink = vec3(0.96, 0.35, 0.7);
  vec3 violet = vec3(0.45, 0.3, 1.0);
  vec3 col = mix(violet, pink, swirl) * (0.35 + 0.9 * swirl2 * r);
  col += vec3(1.0, 0.8, 1.0) * smoothstep(0.35, 0.0, r) * 0.9;
  float alpha = smoothstep(1.0, 0.85, r) * (0.55 + 0.45 * swirl);
  gl_FragColor = vec4(col * 1.6, alpha);
}`
}

function Portal({ onOpen }: { onOpen: (id: string) => void }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        ...portalShader,
        uniforms: { uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide
      }),
    []
  )
  useEffect(() => () => mat.dispose(), [mat])
  useFrame((frame) => {
    mat.uniforms.uTime.value = frame.clock.elapsedTime
  })
  const { pos, yaw } = layout.portal
  const t = layout.terminal
  return (
    <>
      <group position={v3(pos)} rotation={[0, yaw, 0]} onClick={goTo('contact', onOpen)} {...pointer}>
        <mesh position={[0, 2.75, 0]} material={mat}>
          <circleGeometry args={[2.0, 64]} />
        </mesh>
        <Label text="CONTACT" height={0.42} position={[0, 5.55, 0]} tracking={10} color="#f9a8d4" />
      </group>
      <group position={v3(t.pos)} rotation={[0, t.yaw, 0]} onClick={goTo('resume', onOpen)} {...pointer}>
        <Label text="RESUME ↓" height={0.24} position={[0, 2.05, 0]} mono tracking={4} color="#a5f3fc" />
        <mesh position={[0, 1.0, 0]} visible={false}>
          <boxGeometry args={[1.2, 2, 0.8]} />
        </mesh>
      </group>
    </>
  )
}

// ---------------------------------------------------------------- hidden data shards
function Shards() {
  const refs = useRef<Array<THREE.Group | null>>([])
  useFrame((frame) => {
    const t = frame.clock.elapsedTime
    const got = exploreStore.get().shards
    refs.current.forEach((g, i) => {
      if (!g) return
      g.visible = !got.includes(i)
      g.rotation.y = t * 1.6 + i
      g.position.y = layout.shards[i][1] + 1.1 + Math.sin(t * 2 + i) * 0.15
    })
  })
  return (
    <>
      {layout.shards.map((p, i) => (
        <group
          key={i}
          ref={(el) => {
            refs.current[i] = el
          }}
          position={[p[0], p[1] + 1.1, p[2]]}
        >
          <mesh scale={[1, 1.6, 1]}>
            <octahedronGeometry args={[0.16, 0]} />
            <meshBasicMaterial color={[2.4, 2.6, 3]} />
          </mesh>
          <Glow position={[0, 0, 0]} color="#e0f2fe" scale={1.1} opacity={0.6} />
        </group>
      ))}
    </>
  )
}

export function Zones({ lite, onOpen }: { lite: boolean; onOpen: (id: string) => void }) {
  return (
    <>
      <Core onOpen={onOpen} />
      <Kiosks lite={lite} onOpen={onOpen} />
      <Garden onOpen={onOpen} />
      <Gates onOpen={onOpen} />
      <Certs onOpen={onOpen} />
      <Portal onOpen={onOpen} />
      <Shards />
    </>
  )
}
