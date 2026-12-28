import * as THREE from 'three'

type Slot = { influences: number[]; index: number }

/** Every mesh slot driving the named morph target (e.g. the sculpted smile). */
export function findMorph(root: THREE.Object3D, name: string | undefined): Slot[] {
  const slots: Slot[] = []
  if (!name) return slots
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    const index = mesh.morphTargetDictionary?.[name]
    if (index !== undefined && mesh.morphTargetInfluences) slots.push({ influences: mesh.morphTargetInfluences, index })
  })
  return slots
}

export function setMorph(slots: Slot[], weight: number) {
  for (const s of slots) s.influences[s.index] = weight
}
