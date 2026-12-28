import sharp from 'sharp'

/**
 * Avaturn bakes a fairly saturated pink into the lips, which reads as lipstick once the smile
 * stretches them. This tones the lip area of the body's base colour texture down towards the
 * surrounding skin: the lip triangles are found from the mesh (same landmarks as smile.mjs), rasterized
 * into a soft UV mask, and the pixels under it are desaturated and darkened slightly.
 */
const MOUTH = { y: 1.6518, halfWidth: 0.0235 }
const AMOUNT = { desaturate: 0.32, darken: 0.05 }

function inLips(p) {
  const dy = p[1] - MOUTH.y
  return p[2] > 0.06 && Math.abs(p[0]) < MOUTH.halfWidth + 0.004 && dy > -0.012 && dy < 0.0075
}

function rasterize(mask, w, h, a, b, c) {
  const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])))
  const maxX = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0], c[0])))
  const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])))
  const maxY = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1], c[1])))
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
  if (Math.abs(area) < 1e-9) return
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5
      const py = y + 0.5
      const w0 = ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) / area
      const w1 = ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) / area
      if (w0 >= -0.02 && w1 >= -0.02 && 1 - w0 - w1 >= -0.02) mask[y * w + x] = 1
    }
  }
}

function blur(mask, w, h, r) {
  const tmp = new Float32Array(mask.length)
  const out = new Float32Array(mask.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0
      for (let k = -r; k <= r; k++) s += mask[y * w + Math.min(w - 1, Math.max(0, x + k))]
      tmp[y * w + x] = s / (2 * r + 1)
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0
      for (let k = -r; k <= r; k++) s += tmp[Math.min(h - 1, Math.max(0, y + k)) * w + x]
      out[y * w + x] = s / (2 * r + 1)
    }
  }
  return out
}

export async function toneLips(doc) {
  const mesh = doc.getRoot().listMeshes().find((m) => /body/i.test(m.getName()))
  const prim = mesh?.listPrimitives()[0]
  const texture = prim?.getMaterial()?.getBaseColorTexture()
  if (!prim || !texture) throw new Error('no body texture')
  const { data, info } = await sharp(Buffer.from(texture.getImage())).raw().toBuffer({ resolveWithObject: true })
  const { width: w, height: h, channels } = info

  const pos = prim.getAttribute('POSITION')
  const uv = prim.getAttribute('TEXCOORD_0')
  const idx = prim.getIndices()
  const mask = new Float32Array(w * h)
  const p = [0, 0, 0]
  const t = [0, 0]
  const uvPx = (i) => (uv.getElement(i, t), [t[0] * w, t[1] * h])
  let tris = 0
  for (let f = 0; f < idx.getCount(); f += 3) {
    const v = [idx.getScalar(f), idx.getScalar(f + 1), idx.getScalar(f + 2)]
    if (!v.every((i) => inLips(pos.getElement(i, p)))) continue
    rasterize(mask, w, h, uvPx(v[0]), uvPx(v[1]), uvPx(v[2]))
    tris++
  }
  const soft = blur(mask, w, h, Math.max(2, Math.round(w / 512)))

  for (let i = 0; i < w * h; i++) {
    const m = soft[i]
    if (m < 0.002) continue
    const o = i * channels
    const r = data[o]
    const g = data[o + 1]
    const b = data[o + 2]
    const grey = 0.3 * r + 0.59 * g + 0.11 * b
    const keep = 1 - AMOUNT.desaturate * m
    const dark = 1 - AMOUNT.darken * m
    data[o] = Math.round((grey + (r - grey) * keep) * dark)
    data[o + 1] = Math.round((grey + (g - grey) * keep) * dark)
    data[o + 2] = Math.round((grey + (b - grey) * keep) * dark)
  }

  const raw = sharp(data, { raw: { width: w, height: h, channels } })
  const png = texture.getMimeType() === 'image/png'
  const out = png ? await raw.png().toBuffer() : await raw.jpeg({ quality: 92 }).toBuffer()
  texture.setImage(new Uint8Array(out))
  console.log('lips toned:', tris, 'triangles')
}
