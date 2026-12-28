// Grass mask (from scripts/world), filled by <Grass> once loaded; used for footstep sounds
const EXTENT = 32
let mask: { data: Uint8ClampedArray; w: number; h: number } | null = null

export function setGrassMask(data: Uint8ClampedArray, w: number, h: number) {
  mask = { data, w, h }
}

export function onGrass(x: number, z: number) {
  if (!mask) return false
  const u = Math.floor(((x + EXTENT) / (2 * EXTENT)) * mask.w)
  const v = Math.floor(((z + EXTENT) / (2 * EXTENT)) * mask.h)
  if (u < 0 || v < 0 || u >= mask.w || v >= mask.h) return false
  return mask.data[(v * mask.w + u) * 4] > 127
}
