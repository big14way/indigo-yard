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

function toSegment(x, y, ax, ay, bx, by) {
  const ex = bx - ax
  const ey = by - ay
  const t = Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)))
  return Math.hypot(x - ax - ex * t, y - ay - ey * t)
}

// 0 where a resist blocks the dye, 1 where the cloth is open to it.
//   knot   a pebble tied into the cloth: a disc through every layer
//   cord   raffia bound round the whole packet: a band through every layer
//   stitch a sewn line pulled tight: a thin line through every layer
//   paste  cassava starch brushed on one face: it stays where it was painted on
//          the cloth (u, v) and shields only that spot, whatever is folded over it
function openness(tie, x, y, u, v, wobble) {
  switch (tie.type) {
    case 'knot':
      return Math.min(1, Math.max(0, (Math.hypot(x - tie.q[0], y - tie.q[1]) + wobble - tie.r) / 0.012))
    case 'cord':
      return Math.min(1, Math.max(0, (toSegment(x, y, tie.a[0], tie.a[1], tie.b[0], tie.b[1]) + wobble - tie.w) / 0.008))
    case 'stitch':
      return Math.min(1, Math.max(0, (toSegment(x, y, tie.a[0], tie.a[1], tie.b[0], tie.b[1]) + wobble * 0.5 - 0.009) / 0.006))
    case 'paste': {
      const pts = tie.pts
      let d = Math.hypot(u - pts[0][0], v - pts[0][1])
      for (let i = 1; i < pts.length; i++) d = Math.min(d, toSegment(u, v, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]))
      return Math.min(1, Math.max(0, (d + wobble * 0.4 - tie.r) / 0.006))
    }
  }
  return 1
}

// Dye taken up by every point of the cloth, 0 (white) to 1 (deepest blue).
// dips: one entry per dip, each the list of resists that were on at that moment.
export function dyeLevels(folds, dips, size) {
  return dyeRows(folds, dips, size, new Float32Array(size * size), 0, size)
}

// The same, for some rows only, so a large cloth can be worked out a slice at a time.
export function dyeRows(folds, dips, size, levels, from, to) {
  const all = [...new Set(dips.flat())]
  const where = dips.map((ties) => ties.map((t) => all.indexOf(t)))
  const open = new Float32Array(all.length)
  const p = {}
  for (let j = from; j < to; j++) {
    for (let i = 0; i < size; i++) {
      const u = (i + 0.5) / size
      const v = (j + 0.5) / size
      foldPoint(folds, u, v, p)
      const wobble = (noise(u * 18, v * 18) - 0.5) * 0.02 + (noise(u * 61, v * 61) - 0.5) * 0.008
      for (let k = 0; k < all.length; k++) open[k] = openness(all[k], p.x, p.y, u, v, wobble)
      let dye = 0
      for (const ties of where) {
        let o = 1
        for (const k of ties) o *= open[k]
        dye += o
      }
      levels[j * size + i] = Math.min(1, dye / FULL_DIPS)
    }
  }
  return levels
}

const WHITE = [236, 229, 210]
const MID = [70, 114, 178]
const DEEP = [22, 35, 92]

// Cloth comes out of an indigo vat yellow-green and turns blue as the air reaches it.
const FRESH_MID = [156, 176, 92]
const FRESH_DEEP = [78, 116, 72]

// Paint the levels onto a canvas as dyed cotton. fresh: just out of the vat.
export function paintCloth(ctx, levels, size, fresh = false) {
  const mid = fresh ? FRESH_MID : MID
  const deep = fresh ? FRESH_DEEP : DEEP
  const img = ctx.createImageData(size, size)
  const px = img.data
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const t = levels[j * size + i]
      const lo = t < 0.5 ? WHITE : mid
      const hi = t < 0.5 ? mid : deep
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

// The same, over a reach that need not be a whole number of cells: the two
// whole reaches either side of it, mixed.
const REACH = 0.04 // of the cloth's width
function near(a, size) {
  const reach = Math.max(1, size * REACH)
  const low = Math.floor(reach)
  const part = reach - low
  const short = spread(a, size, low)
  if (part < 1e-6) return short
  const long = spread(a, size, low + 1)
  return short.map((v, i) => v + (long[i] - v) * part)
}

// How much of the cloth sits at each shade short of the deepest blue.
function shades(levels) {
  const share = new Float32Array(FULL_DIPS)
  for (let i = 0; i < levels.length; i++) {
    const step = Math.round(levels[i] * FULL_DIPS)
    if (step < FULL_DIPS) share[step] += 1 / levels.length
  }
  return share
}

// How two cloths compare: `right` is the share of the marks made that were
// asked for, `found` the share of the marks asked for that were made, `tone`
// how well the shades agree, and `score` puts them together, 0 to 1.
// A mark within about a finger's width of where it should be counts.
export function compare(made, wanted) {
  const size = Math.round(Math.sqrt(made.length))
  // each cloth is read against its own deepest blue, so a cloth dipped too few
  // times still shows whether its marks are right; it pays for the paleness below
  const deepA = made.reduce((m, v) => Math.max(m, v), 0)
  const deepB = wanted.reduce((m, v) => Math.max(m, v), 0)
  const pale = deepA < deepB - 0.1
  if (deepA < 1e-6) return { score: deepB < 1e-6 ? 1 : 0, right: 0, found: 0, tone: 0, pale }
  made = made.map((v) => v / deepA)
  wanted = wanted.map((v) => v / (deepB || 1))
  const a = made.map((v) => 1 - v)
  const b = wanted.map((v) => 1 - v)
  const nearA = near(a, size)
  const nearB = near(b, size)
  let sumA = 0
  let sumB = 0
  let keptA = 0
  let keptB = 0
  for (let i = 0; i < a.length; i++) {
    sumA += a[i]
    sumB += b[i]
    keptA += Math.min(a[i], nearB[i])
    keptB += Math.min(b[i], nearA[i])
  }
  if (sumA < 1e-6 && sumB < 1e-6) return { score: 1, right: 1, found: 1, tone: 1, pale }
  if (sumA < 1e-6 || sumB < 1e-6) return { score: 0, right: 0, found: 0, tone: 0, pale }
  const right = keptA / sumA
  const found = keptB / sumB
  const shadesA = shades(made)
  const shadesB = shades(wanted)
  let apart = 0
  let total = 0
  for (let i = 0; i < FULL_DIPS; i++) {
    apart += Math.abs(shadesA[i] - shadesB[i])
    total += shadesA[i] + shadesB[i]
  }
  const tone = total ? 1 - apart / total : 1
  // cubed, so a cloth with a third of its marks missing or misplaced is plainly
  // a different cloth, while one a finger's width out loses almost nothing
  const R = right ** 3
  const F = found ** 3
  const depth = Math.min(1, deepA / (deepB || 1))
  const score = R + F ? ((2 * R * F) / (R + F)) * (0.3 + 0.7 * tone) * (0.3 + 0.7 * depth) : 0
  const rest = (sh) => sh[1] + sh[2] + sh[3]
  // white and in-between blue, as shares of each cloth: [made, wanted]
  return { score, right, found, tone, pale, whites: [shadesA[0], shadesB[0]], blues: [rest(shadesA), rest(shadesB)] }
}

export const match = (made, wanted) => compare(made, wanted).score

// A cloth turned or flipped is the same cloth, so judge it the best of the eight ways.
export function judge(made, wanted) {
  const size = Math.round(Math.sqrt(made.length))
  const turned = new Float32Array(made.length)
  let best = null
  for (let way = 0; way < 8; way++) {
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        let x = way & 1 ? size - 1 - i : i
        let y = way & 2 ? size - 1 - j : j
        if (way & 4) [x, y] = [y, x]
        turned[j * size + i] = made[y * size + x]
      }
    }
    const one = compare(turned, wanted)
    if (!best || one.score > best.score) best = one
  }
  return best
}

export const matchAnyWay = (made, wanted) => judge(made, wanted).score
