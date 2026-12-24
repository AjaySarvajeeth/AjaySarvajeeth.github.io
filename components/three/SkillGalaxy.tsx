'use client'

import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { skillStore } from '@/components/skills/store'
import { skillGroups } from '@/data/skills'
import { mulberry32 } from './glowPoints'
import { isUiTarget } from './pointer'
import { ACCENT, getGlowTexture, makeLabelTexture } from './textures'
import { GALAXY_POS, world } from './world'

const HUB_RADIUS = 1.45
/** Skills sit on an ellipse around their hub that faces the camera once the hub swings to the front */
const RING_X = 0.62
const RING_Y = 0.5
const TILT = 0.38
const HUB_SIZE = 0.42
const SKILL_SIZE = 0.18
const LABEL_GAP = 0.1
const noRaycast = () => null

type GalaxyNode = {
  kind: 'hub' | 'skill'
  group: number
  label: string
  home: THREE.Vector3
  scatter: THREE.Vector3
  delay: number
  color: THREE.Color
  /** Label anchor: sprite center (alignment) and offset from the node */
  anchor: THREE.Vector2
  labelOffset: THREE.Vector3
}

function buildGalaxy() {
  const rand = mulberry32(5)
  const direction = () => {
    const y = rand() * 2 - 1
    const a = rand() * Math.PI * 2
    const r = Math.sqrt(1 - y * y)
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)
  }
  const nodes: GalaxyNode[] = []
  const hubAngles: number[] = []
  const hubOf: number[] = []

  skillGroups.forEach((group, g) => {
    const angle = (g / skillGroups.length) * Math.PI * 2
    hubAngles.push(angle)
    const radial = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle))
    const hub = radial.clone().multiplyScalar(HUB_RADIUS)
    // When this hub is swung to the front, -tangent points to screen-right
    const right = new THREE.Vector3(Math.sin(angle), 0, -Math.cos(angle))
    const up = new THREE.Vector3(0, 1, 0)
    const color = new THREE.Color(group.color)
    hubOf.push(nodes.length)
    nodes.push({
      kind: 'hub',
      group: g,
      label: group.name.toUpperCase(),
      home: hub,
      scatter: direction().multiplyScalar(5 + rand() * 4).add(new THREE.Vector3(0, 0, 3)),
      delay: rand() * 0.15,
      color,
      // below the hub, clear of the core that sits above the front of the ring
      anchor: new THREE.Vector2(0.5, 1),
      labelOffset: up.clone().multiplyScalar(-0.16)
    })
    const n = group.items.length
    const ring = Math.max(1, Math.sqrt(n / 8))
    group.items.forEach((item, k) => {
      const phi = Math.PI / 2 + ((k + 0.5) / n) * Math.PI * 2
      const cx = Math.cos(phi)
      const sy = Math.sin(phi)
      const offset = right
        .clone()
        .multiplyScalar(cx * RING_X * ring)
        .addScaledVector(up, sy * RING_Y * ring)
        .addScaledVector(radial, (rand() - 0.5) * 0.2)
      // Labels point away from the hub: right side extends right, left side extends left
      const side = Math.abs(cx) < 0.2 ? 0 : Math.sign(cx)
      const anchor = new THREE.Vector2(side > 0 ? 0 : side < 0 ? 1 : 0.5, side !== 0 ? 0.5 : sy > 0 ? 0 : 1)
      const labelOffset =
        side !== 0 ? right.clone().multiplyScalar(side * LABEL_GAP) : up.clone().multiplyScalar(Math.sign(sy) * LABEL_GAP)
      nodes.push({
        kind: 'skill',
        group: g,
        label: item,
        home: hub.clone().add(offset),
        scatter: direction().multiplyScalar(5 + rand() * 4).add(new THREE.Vector3(0, 0, 3)),
        delay: 0.12 + rand() * 0.28,
        color,
        anchor,
        labelOffset
      })
    })
  })
  return { nodes, hubAngles, hubOf }
}

function useFontsReady() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let alive = true
    const css = getComputedStyle(document.documentElement)
    const loads = [
      document.fonts.load(`600 40px ${css.getPropertyValue('--font-sans').trim() || 'sans-serif'}`),
      document.fonts.load(`600 40px ${css.getPropertyValue('--font-mono').trim() || 'monospace'}`)
    ]
    Promise.allSettled(loads).then(() => alive && setReady(true))
    return () => {
      alive = false
    }
  }, [])
  return ready
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)

/** Interactive 3D map of the AI stack, synced with the HTML SkillsPanel through `skillStore`. */
export function SkillGalaxy({ animate }: { animate: boolean }) {
  const { nodes, hubAngles, hubOf } = useMemo(buildGalaxy, [])
  const glow = useMemo(getGlowTexture, [])
  const fontsReady = useFontsReady()

  const labels = useMemo(() => {
    if (!fontsReady) return null
    const css = getComputedStyle(document.documentElement)
    const sans = css.getPropertyValue('--font-sans').trim() || 'sans-serif'
    const mono = css.getPropertyValue('--font-mono').trim() || 'monospace'
    return nodes.map((n) =>
      n.kind === 'hub'
        ? makeLabelTexture(n.label, { family: mono, size: 40, weight: 600, tracking: 4 })
        : makeLabelTexture(n.label, { family: sans, size: 40, weight: 500, color: '#e5f6ff' })
    )
  }, [fontsReady, nodes])
  useEffect(() => () => labels?.forEach((l) => l.texture.dispose()), [labels])

  const nodeMats = useMemo(
    () =>
      nodes.map(
        (n) =>
          new THREE.SpriteMaterial({
            map: glow,
            color: n.color,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending
          })
      ),
    [nodes, glow]
  )
  const labelMats = useMemo(
    () =>
      labels?.map(
        (l) => new THREE.SpriteMaterial({ map: l.texture, transparent: true, depthWrite: false, depthTest: false })
      ) ?? null,
    [labels]
  )

  // core → hub and hub → skill links, rewritten every frame while nodes fly in
  const links = useMemo(() => {
    const pairs: Array<[number, number]> = []
    nodes.forEach((n, i) => {
      if (n.kind === 'hub') pairs.push([-1, i])
      else pairs.push([hubOf[n.group], i])
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pairs.length * 6), 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pairs.length * 6), 3))
    return { pairs, geometry: g }
  }, [nodes, hubOf])
  const linkMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      }),
    []
  )
  const orbit = useMemo(() => {
    const pts = Array.from({ length: 129 }, (_, i) => {
      const a = (i / 128) * Math.PI * 2
      return new THREE.Vector3(Math.cos(a) * HUB_RADIUS, 0, Math.sin(a) * HUB_RADIUS)
    })
    return new THREE.BufferGeometry().setFromPoints(pts)
  }, [])
  const orbitMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: ACCENT.cyan,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      }),
    []
  )
  useEffect(
    () => () => {
      nodeMats.forEach((m) => m.dispose())
      labelMats?.forEach((m) => m.dispose())
      links.geometry.dispose()
      linkMat.dispose()
      orbit.dispose()
      orbitMat.dispose()
    },
    [nodeMats, labelMats, links, linkMat, orbit, orbitMat]
  )

  const root = useRef<THREE.Group>(null)
  const spin = useRef<THREE.Group>(null)
  const core = useRef<THREE.Group>(null)
  const coreWire = useRef<THREE.MeshBasicMaterial>(null)
  const coreGlow = useRef<THREE.SpriteMaterial>(null)
  const nodeSprites = useRef<Array<THREE.Sprite | null>>([])
  const labelSprites = useRef<Array<THREE.Sprite | null>>([])
  const focus = useRef<number[]>(skillGroups.map((_, g) => (g === 0 ? 1 : 0)))
  const hoverIndex = useRef<number | null>(null)
  const positions = useMemo(() => nodes.map(() => new THREE.Vector3()), [nodes])
  const alphas = useMemo(() => new Float32Array(nodes.length), [nodes])

  useFrame((state, delta) => {
    const g = world.params.galaxy
    const r = root.current
    if (!r) return
    r.visible = g > 0.002
    if (!r.visible) return
    const dt = Math.min(delta, 0.05)
    const { active, hovered } = skillStore.get()
    // Phones view the galaxy from further back; keep labels legible
    const labelScale = world.compact ? 1.3 : 1

    focus.current.forEach((w, i) => {
      focus.current[i] = animate ? THREE.MathUtils.damp(w, i === active ? 1 : 0, 5, dt) : i === active ? 1 : 0
    })

    // Swing the active group's hub to the front, with a slow idle sway
    if (spin.current) {
      const sway = animate ? Math.sin(state.clock.elapsedTime * 0.35) * 0.12 : 0
      const target = hubAngles[active] - Math.PI / 2 + sway
      const current = spin.current.rotation.y
      const diff = ((((target - current + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI
      spin.current.rotation.y = animate ? current + diff * (1 - Math.exp(-2.6 * dt)) : target
    }
    if (core.current && animate) {
      core.current.rotation.x += dt * 0.25
      core.current.rotation.y += dt * 0.4
    }
    if (coreWire.current) coreWire.current.opacity = 0.45 * g
    if (coreGlow.current) coreGlow.current.opacity = 0.55 * g
    orbitMat.opacity = 0.18 * g

    nodes.forEach((n, i) => {
      const t = THREE.MathUtils.clamp((g - n.delay) / 0.6, 0, 1)
      const p = positions[i].lerpVectors(n.scatter, n.home, easeOutCubic(t))
      const alpha = THREE.MathUtils.smoothstep(t, 0, 0.35)
      alphas[i] = alpha
      const w = focus.current[n.group]
      const isHover = hovered === n.label || hoverIndex.current === i ? 1 : 0

      const sprite = nodeSprites.current[i]
      if (sprite) {
        sprite.position.copy(p)
        const base = n.kind === 'hub' ? HUB_SIZE * (1 + 0.25 * w) : SKILL_SIZE * (1 + 0.6 * isHover + 0.2 * w)
        sprite.scale.setScalar(base)
        nodeMats[i].opacity = alpha * (n.kind === 'hub' ? 0.6 + 0.4 * w : 0.3 + 0.7 * Math.max(w, isHover))
      }
      const label = labelSprites.current[i]
      if (label && labels && labelMats) {
        const h = (n.kind === 'hub' ? 0.13 : 0.15) * labelScale
        label.scale.set(h * labels[i].aspect, h, 1)
        label.position.copy(p).addScaledVector(n.labelOffset, labelScale)
        const o = n.kind === 'hub' ? alpha * (0.35 + 0.65 * w) : alpha * Math.max(w * 0.95, isHover)
        labelMats[i].opacity = o
        label.visible = o > 0.02
      }
    })

    const pos = links.geometry.getAttribute('position') as THREE.BufferAttribute
    const col = links.geometry.getAttribute('color') as THREE.BufferAttribute
    links.pairs.forEach(([a, b], k) => {
      const from = a < 0 ? null : positions[a]
      pos.setXYZ(k * 2, from ? from.x : 0, from ? from.y : 0, from ? from.z : 0)
      pos.setXYZ(k * 2 + 1, positions[b].x, positions[b].y, positions[b].z)
      const n = nodes[b]
      const strength = alphas[b] * (a < 0 ? 0.55 : 0.18 + 0.5 * focus.current[n.group])
      col.setXYZ(k * 2, n.color.r * strength, n.color.g * strength, n.color.b * strength)
      col.setXYZ(k * 2 + 1, n.color.r * strength, n.color.g * strength, n.color.b * strength)
    })
    pos.needsUpdate = true
    col.needsUpdate = true
  })

  const interactive = (e: ThreeEvent<PointerEvent | MouseEvent>) =>
    world.params.galaxy > 0.6 && !isUiTarget(e.nativeEvent)

  return (
    <group ref={root} position={GALAXY_POS}>
      <group rotation={[TILT, 0, 0]}>
        <group ref={spin}>
          <group ref={core}>
            <mesh raycast={noRaycast}>
              <icosahedronGeometry args={[0.24, 1]} />
              <meshBasicMaterial
                ref={coreWire}
                color={ACCENT.cyan}
                wireframe
                transparent
                depthWrite={false}
                blending={THREE.AdditiveBlending}
                toneMapped={false}
              />
            </mesh>
          </group>
          <sprite scale={[1.0, 1.0, 1]} raycast={noRaycast}>
            <spriteMaterial
              ref={coreGlow}
              map={glow}
              color={ACCENT.cyanSoft}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </sprite>
          <lineLoop geometry={orbit} material={orbitMat} raycast={noRaycast} />
          <lineSegments geometry={links.geometry} material={linkMat} frustumCulled={false} raycast={noRaycast} />

          {nodes.map((n, i) => (
            <sprite
              key={`node-${i}`}
              ref={(el) => {
                nodeSprites.current[i] = el
              }}
              material={nodeMats[i]}
              onPointerOver={(e) => {
                if (!interactive(e)) return
                e.stopPropagation()
                hoverIndex.current = i
                if (n.kind === 'skill') skillStore.set({ hovered: n.label })
                document.body.style.cursor = 'pointer'
              }}
              onPointerOut={() => {
                if (hoverIndex.current !== i) return
                hoverIndex.current = null
                if (n.kind === 'skill') skillStore.set({ hovered: null })
                document.body.style.cursor = ''
              }}
              onClick={(e) => {
                if (!interactive(e)) return
                e.stopPropagation()
                skillStore.set({ active: n.group, pinned: true })
              }}
            />
          ))}
          {labelMats
            ? nodes.map((n, i) => (
                <sprite
                  key={`label-${i}`}
                  ref={(el) => {
                    labelSprites.current[i] = el
                  }}
                  material={labelMats[i]}
                  center={n.anchor}
                  renderOrder={5}
                  raycast={noRaycast}
                />
              ))
            : null}
        </group>
      </group>
    </group>
  )
}
