'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { skillGroups } from '@/data/skills'
import { createGlowPointsMaterial, mulberry32, syncPointScale } from '@/components/three/glowPoints'
import layout from './layout.json'
import { exploreStore, interactableById } from './store'

// Energy flows from the roots up the trunk and out along each branch (TubeGeometry uv.x runs root → tip)
const branchShader = {
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uGlow;
uniform float uOffset;
varying vec2 vUv;
void main() {
  float x = fract(vUv.x * 2.0 - uTime * 0.5 + uOffset);
  float pulse = pow(1.0 - x, 8.0);
  vec3 col = uColor * (0.35 + 0.6 * uGlow + (2.2 + 2.0 * uGlow) * pulse);
  gl_FragColor = vec4(col, 1.0);
}`
}

function branchMaterial(color: THREE.ColorRepresentation, offset: number) {
  return new THREE.ShaderMaterial({
    ...branchShader,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uGlow: { value: 0 }, uOffset: { value: offset } }
  })
}

/** The skills district's centrepiece: a glowing tree with one branch per skill group, each ending at its crystal. */
export function NeuralTree() {
  const gl = useThree((s) => s.gl)
  const tree = useMemo(() => {
    const c = layout.garden.center
    const base = new THREE.Vector3(c[0], 0.35, c[2])
    const crown = new THREE.Vector3(c[0], 3.6, c[2])
    const trunkCurve = new THREE.CatmullRomCurve3([base, new THREE.Vector3(c[0] + 0.25, 1.4, c[2] - 0.15), new THREE.Vector3(c[0] - 0.15, 2.6, c[2] + 0.1), crown])
    const trunk = { geometry: new THREE.TubeGeometry(trunkCurve, 40, 0.16, 8), material: branchMaterial('#c4b5fd', 0) }
    const rand = mulberry32(5)
    const leafPos: number[] = []
    const leafCol: number[] = []
    const branches = layout.garden.crystals.slice(0, skillGroups.length).map((cr, i) => {
      const tip = new THREE.Vector3(cr.pos[0], 2.15, cr.pos[2])
      const out = tip.clone().sub(base).setY(0).normalize()
      const start = trunkCurve.getPoint(0.62 + (i % 3) * 0.12)
      const curve = new THREE.CatmullRomCurve3([
        start,
        start.clone().addScaledVector(out, 1.2).setY(start.y + 0.7),
        tip.clone().addScaledVector(out, -0.6).setY(3.4),
        tip
      ])
      const color = new THREE.Color(skillGroups[i].color)
      // Leaves: glowing nodes clustered along the outer half of the branch
      for (let k = 0; k < 70; k++) {
        const p = curve.getPoint(0.35 + rand() * 0.6)
        const r = 0.25 + rand() * 0.55
        const a = rand() * Math.PI * 2
        leafPos.push(p.x + Math.cos(a) * r, p.y + (rand() - 0.3) * 0.5, p.z + Math.sin(a) * r)
        leafCol.push(color.r, color.g, color.b)
      }
      return { geometry: new THREE.TubeGeometry(curve, 40, 0.05, 6), material: branchMaterial(color, i * 0.17), index: i }
    })
    // Crown of the tree
    for (let k = 0; k < 160; k++) {
      const a = rand() * Math.PI * 2
      const r = Math.sqrt(rand()) * 1.6
      leafPos.push(crown.x + Math.cos(a) * r, crown.y + 0.2 + (rand() - 0.5) * 0.8 * (1 - r / 2), crown.z + Math.sin(a) * r)
      const c = new THREE.Color(skillGroups[k % skillGroups.length].color)
      leafCol.push(c.r, c.g, c.b)
    }
    const leaves = new THREE.BufferGeometry()
    leaves.setAttribute('position', new THREE.Float32BufferAttribute(leafPos, 3))
    leaves.setAttribute('color', new THREE.Float32BufferAttribute(leafCol, 3))
    const sizes = new Float32Array(leafPos.length / 3).map(() => 0.12 + rand() * 0.14)
    leaves.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    return { trunk, branches, leaves }
  }, [])
  const leafMaterial = useMemo(() => createGlowPointsMaterial({ opacity: 0.9 }), [])
  useEffect(
    () => () => {
      tree.trunk.geometry.dispose()
      tree.trunk.material.dispose()
      tree.branches.forEach((b) => (b.geometry.dispose(), b.material.dispose()))
      tree.leaves.dispose()
      leafMaterial.dispose()
    },
    [tree, leafMaterial]
  )

  useFrame((frame, delta) => {
    const t = frame.clock.elapsedTime
    syncPointScale(leafMaterial, gl)
    tree.trunk.material.uniforms.uTime.value = t
    const near = exploreStore.get().near
    const focus = near?.startsWith('skill-') ? interactableById.get(near)?.index : -1
    tree.branches.forEach((b) => {
      b.material.uniforms.uTime.value = t
      const g = b.material.uniforms.uGlow
      g.value = THREE.MathUtils.damp(g.value, b.index === focus ? 1 : 0, 4, Math.min(delta, 0.05))
    })
  })

  return (
    <group>
      <mesh geometry={tree.trunk.geometry} material={tree.trunk.material} />
      {tree.branches.map((b) => (
        <mesh key={b.index} geometry={b.geometry} material={b.material} />
      ))}
      <points geometry={tree.leaves} material={leafMaterial} />
    </group>
  )
}
