/**
 * Adds a `smile` morph target to the Avaturn body. The T-pose export has no facial blendshapes, so the
 * shape is sculpted procedurally to match Ajay's real smile (wide, nearly straight, thin lips): mouth
 * corners pulled out and back, lips stretched thinner, cheeks lifted and the lower eyelids raised a touch
 * (so the eyes smile too). Coordinates are the export's T-pose mesh space (metres, y up, face towards +z);
 * landmarks were measured from an orthographic render of the face.
 */
const MOUTH = { y: 1.6518, halfWidth: 0.0235, z: 0.082 }
const CHEEK = { x: 0.04, y: 1.672, z: 0.07 }
const LID = { x: 0.031, y: 1.708, z: 0.075 }

const gauss = (d, sigma) => Math.exp(-((d / sigma) ** 2))
const dist = (p, x, y, z) => Math.hypot(p[0] - x, p[1] - y, p[2] - z)

export function smileDelta(p, n) {
  const out = [0, 0, 0]
  // Only the front of the face
  if (p[2] < 0.02 || n[2] < -0.2 || p[1] < 1.6 || p[1] > 1.75 || Math.abs(p[0]) > 0.075) return out
  const dy = p[1] - MOUTH.y
  for (const s of [-1, 1]) {
    // Mouth corners: mostly out and back (a wide smile), only slightly up. The falloff is tight above
    // the corner so the moustache doesn't curl, wider below it and out towards the cheek
    const dx = p[0] - s * MOUTH.halfWidth
    const sx = s * dx > 0 ? 0.02 : 0.016
    const sy = dy > 0 ? 0.0065 : 0.012
    const c = Math.exp(-((dx / sx) ** 2) - ((dy / sy) ** 2) - (((p[2] - MOUTH.z) / 0.02) ** 2))
    out[0] += s * 0.0052 * c
    out[1] += 0.0034 * c
    out[2] -= 0.0042 * c
    // Cheeks: lifted and pushed forward
    const k = gauss(dist(p, s * CHEEK.x, CHEEK.y, CHEEK.z), 0.017)
    out[0] += s * 0.001 * k
    out[1] += 0.0036 * k
    out[2] += 0.0022 * k
    // Lower eyelids: a gentle squint
    const l = gauss(dist(p, s * LID.x, LID.y, LID.z), 0.009)
    out[1] += 0.0014 * l
  }
  // Lips: stretched wider and thinner (pulled towards the lip line), so less of the red shows,
  // with the line itself kept nearly straight
  const across = gauss(Math.max(0, Math.abs(p[0]) - MOUTH.halfWidth), 0.007)
  const band = dy > 0 ? gauss(dy, 0.0065) : gauss(dy, 0.0105)
  const lip = across * band
  const u = Math.min(1, Math.abs(p[0]) / MOUTH.halfWidth)
  out[0] += p[0] * 0.1 * lip
  out[1] += -dy * 0.32 * lip + 0.0012 * u * u * lip
  // The lower lip presses back against the teeth
  if (dy < 0) out[2] -= 0.0016 * lip
  return out
}

/** Adds the target to the body mesh in a glTF-Transform document. */
export function addSmile(doc) {
  const mesh = doc.getRoot().listMeshes().find((m) => /body/i.test(m.getName()))
  if (!mesh) throw new Error('no body mesh')
  const buffer = doc.getRoot().listBuffers()[0]
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION')
    const nrm = prim.getAttribute('NORMAL')
    const deltas = new Float32Array(pos.getCount() * 3)
    const p = [0, 0, 0]
    const n = [0, 0, 1]
    let moved = 0
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, p)
      if (nrm) nrm.getElement(i, n)
      const d = smileDelta(p, n)
      deltas.set(d, i * 3)
      if (Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) > 1e-5) moved++
    }
    const acc = doc.createAccessor('smile').setType('VEC3').setArray(deltas).setBuffer(buffer)
    prim.addTarget(doc.createPrimitiveTarget('smile').setAttribute('POSITION', acc))
    console.log('smile target:', moved, 'vertices')
  }
  mesh.setWeights([0])
  mesh.setExtras({ ...mesh.getExtras(), targetNames: ['smile'] })
}
