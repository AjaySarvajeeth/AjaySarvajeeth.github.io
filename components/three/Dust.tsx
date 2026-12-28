'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { createGlowPointsMaterial, mulberry32, syncPointScale } from './glowPoints'
import { ACCENT } from './textures'
import { world } from './world'

const DUST = 1400
const STREAKS = 260
const Z_NEAR = 8
const Z_FAR = -80

/** Floating "latent space" dust along the whole camera path, plus warp streaks while flying. */
export function Dust({ animate, lite }: { animate: boolean; lite: boolean }) {
  const gl = useThree((s) => s.gl)

  const dust = useMemo(() => {
    const rand = mulberry32(11)
    const pos = new Float32Array(DUST * 3)
    const col = new Float32Array(DUST * 3)
    const size = new Float32Array(DUST)
    const cyan = new THREE.Color(ACCENT.cyanSoft)
    const white = new THREE.Color('#ffffff')
    const c = new THREE.Color()
    for (let i = 0; i < DUST; i++) {
      pos[i * 3] = (rand() - 0.5) * 26
      pos[i * 3 + 1] = -5 + rand() * 14
      pos[i * 3 + 2] = Z_NEAR + rand() * (Z_FAR - Z_NEAR)
      c.copy(white).lerp(cyan, rand()).multiplyScalar(0.35 + rand() * 0.45)
      c.toArray(col, i * 3)
      size[i] = 0.035 + rand() * 0.06
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    // Points are randomly ordered, so drawing a prefix thins the field evenly
    g.setDrawRange(0, lite ? Math.round(DUST * 0.4) : DUST)
    return g
  }, [lite])
  const dustMat = useMemo(() => createGlowPointsMaterial({ opacity: 0.8, near: 0.4, far: 34 }), [])

  const streaks = useMemo(() => {
    const rand = mulberry32(23)
    const base = new Float32Array(STREAKS * 3)
    for (let i = 0; i < STREAKS; i++) {
      base[i * 3] = (rand() - 0.5) * 12
      base[i * 3 + 1] = -1.5 + rand() * 6
      base[i * 3 + 2] = Z_NEAR + rand() * (Z_FAR - Z_NEAR)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STREAKS * 6), 3))
    return { base, geometry: g }
  }, [])
  const streakMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: ACCENT.cyanSoft,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      }),
    []
  )
  useEffect(
    () => () => {
      dust.dispose()
      dustMat.dispose()
      streaks.geometry.dispose()
      streakMat.dispose()
    },
    [dust, dustMat, streaks, streakMat]
  )
  const streakObj = useRef<THREE.LineSegments>(null)
  const dir = useMemo(() => new THREE.Vector3(), [])

  useFrame(() => {
    syncPointScale(dustMat, gl)
    const line = streakObj.current
    if (!line) return
    // Streaks stretch along the camera's motion, so fast scrolling between stations reads as a warp
    const intensity = animate && !lite ? THREE.MathUtils.clamp((world.speed - 2) / 14, 0, 1) : 0
    line.visible = intensity > 0.01
    if (!line.visible) return
    streakMat.opacity = intensity * 0.55
    dir.copy(world.velocity).normalize()
    const len = 0.4 + intensity * 2.4
    const pos = streaks.geometry.getAttribute('position') as THREE.BufferAttribute
    const b = streaks.base
    for (let i = 0; i < STREAKS; i++) {
      const x = b[i * 3]
      const y = b[i * 3 + 1]
      const z = b[i * 3 + 2]
      pos.setXYZ(i * 2, x, y, z)
      pos.setXYZ(i * 2 + 1, x - dir.x * len, y - dir.y * len, z - dir.z * len)
    }
    pos.needsUpdate = true
  })

  return (
    <>
      <points geometry={dust} material={dustMat} frustumCulled={false} />
      <lineSegments ref={streakObj} geometry={streaks.geometry} material={streakMat} frustumCulled={false} />
    </>
  )
}
