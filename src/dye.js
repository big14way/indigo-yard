// What the indigo does. A tie keeps dye out of every layer under it, so the
// pattern on the open cloth is the tie's shape mirrored through every fold.

import { foldPoint } from './fold.js'

export const FULL_DIPS = 4 // dips for the deepest blue

function hash(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}

// Smooth noise, so resist edges wander the way real dye creeps under a tie.
function noise(x, y) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const u = xf * xf * (3 - 2 * xf)
  const v = yf * yf * (3 - 2 * yf)
  const a = hash(xi, yi)
  const b = hash(xi + 1, yi)
  const c = hash(xi, yi + 1)
  const d = hash(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

// 0 where a tie blocks the dye, 1 where the cloth is open to it.
function openness(tie, x, y, wobble) {
  if (tie.type === 'knot') {
    const d = Math.hypot(x - tie.q[0], y - tie.q[1]) + wobble
    return Math.min(1, Math.max(0, (d - tie.r) / 0.012))
  }
  const ax = tie.a[0]
  const ay = tie.a[1]
  const bx = tie.b[0] - ax
  const by = tie.b[1] - ay
  const t = Math.min(1, Math.max(0, ((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1)))
  const d = Math.hypot(x - ax - bx * t, y - ay - by * t) + wobble
  return Math.min(1, Math.max(0, (d - tie.w) / 0.008))
}

// Dye taken up by every point of the cloth, 0 (white) to 1 (deepest blue).
// dips: one entry per dip, each the list of ties that were on at that moment.
export function dyeLevels(folds, dips, size) {
  const levels = new Float32Array(size * size)
  const p = {}
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = (i + 0.5) / size
      const v = (j + 0.5) / size
      foldPoint(folds, u, v, p)
      const wobble = (noise(u * 18, v * 18) - 0.5) * 0.02 + (noise(u * 61, v * 61) - 0.5) * 0.008
      let dye = 0
      for (const ties of dips) {
        let open = 1
        for (const tie of ties) {
          open *= openness(tie, p.x, p.y, wobble)
          if (open === 0) break
        }
        dye += open
      }
      levels[j * size + i] = Math.min(1, dye / FULL_DIPS)
    }
  }
  return levels
}

const WHITE = [236, 229, 210]
const MID = [66, 108, 170]
const DEEP = [17, 27, 71]

// Paint the levels onto a canvas as dyed cotton.
export function paintCloth(ctx, levels, size) {
  const img = ctx.createImageData(size, size)
  const px = img.data
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const t = levels[j * size + i]
      const lo = t < 0.5 ? WHITE : MID
      const hi = t < 0.5 ? MID : DEEP
      const k = t < 0.5 ? t * 2 : (t - 0.5) * 2
      // weave: fine threads plus slow unevenness in how the cotton took the dye
      const weave = 0.94 + 0.06 * noise(i * 0.9, j * 0.11) * noise(i * 0.11, j * 0.9) * 2
      const blotch = 0.95 + 0.07 * noise(i / 37, j / 37)
      const shade = weave * blotch
      const o = (j * size + i) * 4
      px[o] = Math.min(255, (lo[0] + (hi[0] - lo[0]) * k) * shade)
      px[o + 1] = Math.min(255, (lo[1] + (hi[1] - lo[1]) * k) * shade)
      px[o + 2] = Math.min(255, (lo[2] + (hi[2] - lo[2]) * k) * shade)
      px[o + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
}

// How close two cloths are, comparing where each stayed light. 0 to 1.
export function match(a, b) {
  let both = 0
  let either = 0
  for (let i = 0; i < a.length; i++) {
    const ra = 1 - a[i]
    const rb = 1 - b[i]
    both += Math.min(ra, rb)
    either += Math.max(ra, rb)
  }
  return either === 0 ? 1 : both / either
}
