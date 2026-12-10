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
const MID = [70, 114, 178]
const DEEP = [22, 35, 92]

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

// Spread every value over its neighbours within r cells (a max filter).
function spread(a, size, r) {
  const tmp = new Float32Array(a.length)
  const out = new Float32Array(a.length)
  for (let pass = 0; pass < 2; pass++) {
    const src = pass ? tmp : a
    const dst = pass ? out : tmp
    const step = pass ? size : 1
    const line = pass ? 1 : size
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        let most = 0
        for (let k = Math.max(0, i - r); k <= Math.min(size - 1, i + r); k++) most = Math.max(most, src[j * line + k * step])
        dst[j * line + i * step] = most
      }
    }
  }
  return out
}

// How close two cloths are, 0 to 1. It compares where each stayed light, and
// how light. A mark within about a finger's width of where it should be counts.
export function match(made, wanted) {
  const size = Math.round(Math.sqrt(made.length))
  const a = made.map((v) => 1 - v)
  const b = wanted.map((v) => 1 - v)
  const r = Math.max(1, Math.round(size * 0.045))
  const nearA = spread(a, size, r)
  const nearB = spread(b, size, r)
  let sumA = 0
  let sumB = 0
  let keptA = 0
  let keptB = 0
  for (let i = 0; i < a.length; i++) {
    sumA += a[i]
    sumB += b[i]
    keptA += Math.min(a[i], nearB[i]) // marks made that were asked for
    keptB += Math.min(b[i], nearA[i]) // marks asked for that were made
  }
  if (sumA < 1e-6 && sumB < 1e-6) return 1
  if (sumA < 1e-6 || sumB < 1e-6) return 0
  const right = keptA / sumA
  const found = keptB / sumB
  if (right + found === 0) return 0
  // the same marks at the wrong size lose a little
  const size_ = Math.sqrt(Math.min(sumA, sumB) / Math.max(sumA, sumB))
  return ((2 * right * found) / (right + found)) * (0.6 + 0.4 * size_)
}
