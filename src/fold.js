// Cloth folding maths. The cloth is the unit square in (u, v).
// A fold is { c: [x, y], n: [x, y] }: the side where (p - c) . n > 0 is lifted
// and laid over the other side, so a folded point ends at its mirror image.

const EPS = 1e-6

// Fold directions a dyer can use: across, along, and the two diagonals.
export const DIRECTIONS = [
  [1, 0],
  [0, 1],
  [Math.SQRT1_2, Math.SQRT1_2],
  [Math.SQRT1_2, -Math.SQRT1_2],
]

export function side(p, f) {
  return (p[0] - f.c[0]) * f.n[0] + (p[1] - f.c[1]) * f.n[1]
}

export function reflect(p, f) {
  const d = side(p, f)
  return [p[0] - 2 * d * f.n[0], p[1] - 2 * d * f.n[1]]
}

// Where a cloth point sits in the folded packet, and at which layer.
// The stack doubles with every fold; the lifted half lands on top, upside down.
export function foldPoint(folds, u, v, out) {
  let x = u
  let y = v
  let layer = 0
  let stack = 1
  for (let i = 0; i < folds.length; i++) {
    const f = folds[i]
    const d = (x - f.c[0]) * f.n[0] + (y - f.c[1]) * f.n[1]
    if (d > 0) {
      x -= 2 * d * f.n[0]
      y -= 2 * d * f.n[1]
      layer = stack + (stack - 1 - layer)
    }
    stack *= 2
  }
  out.x = x
  out.y = y
  out.layer = layer
  out.stack = stack
  return out
}

export function centroid(poly) {
  let a = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i]
    const [x1, y1] = poly[(i + 1) % poly.length]
    const k = x0 * y1 - x1 * y0
    a += k
    cx += (x0 + x1) * k
    cy += (y0 + y1) * k
  }
  return [cx / (3 * a), cy / (3 * a)]
}

// The part of the packet that stays on the table after a fold.
export function clip(poly, f) {
  const out = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const da = side(a, f)
    const db = side(b, f)
    if (da <= EPS) out.push(a)
    if ((da < -EPS && db > EPS) || (da > EPS && db < -EPS)) {
      const t = da / (da - db)
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  }
  return out
}

function isMirror(poly, f) {
  return poly.every((p) => {
    const r = reflect(p, f)
    return poly.some((q) => Math.abs(q[0] - r[0]) < 1e-4 && Math.abs(q[1] - r[1]) < 1e-4)
  })
}

// Folds that lay one half of the packet exactly over the other.
export function neatFolds(poly) {
  const c = centroid(poly)
  const folds = []
  for (const n of DIRECTIONS) {
    const f = { c, n }
    if (isMirror(poly, f)) folds.push(f)
  }
  return folds
}

export function inside(poly, p) {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

export const SQUARE = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
]

// Which fold's crease runs through a point of the open cloth: its number, or -1.
export function creaseAt(folds, u, v, width) {
  let x = u
  let y = v
  for (let i = 0; i < folds.length; i++) {
    const f = folds[i]
    const d = (x - f.c[0]) * f.n[0] + (y - f.c[1]) * f.n[1]
    if (Math.abs(d) < width) return i
    if (d > 0) {
      x -= 2 * d * f.n[0]
      y -= 2 * d * f.n[1]
    }
  }
  return -1
}

// The spot of the open cloth that faces up at a point of the folded packet.
// The bottom layer never moves, and each fold lays part of it on top.
export function topFace(folds, p) {
  return folds.length ? reflect(p, folds[folds.length - 1]) : p
}

// The stretch of a line that lies on the packet.
export function chord(poly, p, dir) {
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const ex = b[0] - a[0]
    const ey = b[1] - a[1]
    const den = dir[0] * ey - dir[1] * ex
    if (Math.abs(den) < 1e-9) continue
    const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / den
    const s = ((a[0] - p[0]) * dir[1] - (a[1] - p[1]) * dir[0]) / den
    if (s >= -1e-6 && s <= 1 + 1e-6) {
      lo = Math.min(lo, t)
      hi = Math.max(hi, t)
    }
  }
  if (!(hi > lo)) return null
  return [
    [p[0] + dir[0] * lo, p[1] + dir[1] * lo],
    [p[0] + dir[0] * hi, p[1] + dir[1] * hi],
  ]
}
