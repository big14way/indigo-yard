// The day book: what customers ask for, and the cloth of the day.
// Every order is a recipe, so the cloth shown to the player is one the
// yard can really make.

import { SQUARE, chord, clip, inside, neatFolds } from './fold.js'
import { dyeLevels } from './dye.js'

const S = Math.SQRT1_2
const H = { c: [0.5, 0.5], n: [1, 0] } // in half, side to side
const V = { c: [0.5, 0.5], n: [0, 1] } // in half, top to bottom
const Q = { c: [0.25, 0.5], n: [1, 0] } // a half into a quarter strip
const R = { c: [0.5, 0.25], n: [0, 1] }
const D = { c: [0.25, 0.25], n: [S, -S] } // a quarter into a triangle

const knot = (x, y, r = 0.05) => ({ type: 'knot', q: [x, y], r })
const cord = (ax, ay, bx, by, w = 0.018) => ({ type: 'cord', a: [ax, ay], b: [bx, by], w })
const stitch = (ax, ay, bx, by) => ({ type: 'stitch', a: [ax, ay], b: [bx, by] })
const paste = (...pts) => ({ type: 'paste', pts, r: 0.025 }) // points on the open cloth
const times = (n, ties) => Array.from({ length: n }, () => ties)

function order(name, customer, price, tools, note, folds, dips) {
  return { name, customer, price, tools, note, folds, dips }
}

const moon = knot(0.25, 0.25, 0.085)
const seed = knot(0.125, 0.125)
const petalA = knot(0.125, 0.3125)
const petalB = knot(0.3125, 0.4375)
const road = cord(0.125, 0, 0.125, 1)
const paneV = cord(0.25, 0, 0.25, 0.5)
const paneH = cord(0, 0.25, 0.5, 0.25)
const slant = cord(0.25, 0.5, 0, 0.25)
const eye = knot(0.25, 0.25, 0.085)
const pupil = knot(0.25, 0.25)
const stone = knot(0.03125, 0.25)
const stone2 = knot(0.03125, 0.75)
const wide = cord(0.0625, 0, 0.0625, 1)
const thin = cord(0.1875, 0, 0.1875, 1)
const wingA = stitch(0.0625, 0.4375, 0.25, 0.25)
const wingB = stitch(0.25, 0.25, 0.4375, 0.4375)
const wingC = stitch(0.0625, 0.25, 0.25, 0.0625)
const wingD = stitch(0.25, 0.0625, 0.4375, 0.25)
const rayA = stitch(0.0625, 0.4375, 0.4375, 0.4375)
const rayB = stitch(0.0625, 0.3125, 0.0625, 0.4375)
const heart = knot(0.375, 0.4375)
const corner = knot(0.125, 0.125)
const mark = paste([0.125, 0.625], [0.375, 0.625], [0.375, 0.875], [0.125, 0.875], [0.125, 0.625])
const sign = paste([0.6875, 0.75], [0.75, 0.6875], [0.8125, 0.75], [0.75, 0.8125], [0.6875, 0.75])

export const TOOLS = ['fold', 'knot', 'bigknot', 'cord', 'stitch', 'paste']

export const ORDERS = [
  order('Four moons', 'Iya Sade, for a wrapper', 4000, 3,
    'Fold the cloth in half twice. Tie one big knot in the middle. Dip four times, then unfold.',
    [H, V], times(4, [moon])),
  order('Sixteen seeds', 'Folake, for her stall', 5000, 3,
    'Every fold doubles the marks. Four folds, one small knot.',
    [H, V, Q, R], times(4, [seed])),
  order('Eight petals', 'Baba Tunde, for a cap', 6000, 3,
    'A fold from corner to corner turns the pattern round the middle.',
    [H, V, D], times(4, [petalA, petalB])),
  order('Four roads', 'Kehinde, for a shirt', 7000, 4,
    'New: the cord. Bind it along a folded strip and every layer gets a stripe.',
    [H, Q], times(4, [road])),
  order('Window', 'Auntie Bose, for curtains', 8000, 4,
    'Two cords, crossed.',
    [H, V], times(4, [paneV, paneH])),
  order('Diamond', 'Taiwo, for a head tie', 9000, 4,
    'A cord across a triangle.',
    [H, V, D], times(4, [slant])),
  order('Ringed moons', 'Iya Sade, back again', 10000, 4,
    'New: shades. Whatever you untie between dips comes out pale blue, not white. Swap the big knot for a small one after two dips.',
    [H, V], [[eye], [eye], [pupil], [pupil]]),
  order('Road and stones', 'Mr Lawal, for a gown', 11000, 4,
    'White stripes with pale stones along the edge.',
    [H, Q], [[road, stone, stone2], [road, stone, stone2], [road], [road]]),
  order('Three blues', 'Folake, for her daughter', 12000, 4,
    'Two cords. One stays on for every dip, the other comes off after two.',
    [H, Q], [[wide, thin], [wide, thin], [wide], [wide]]),
  order('Bird tracks', 'Ayo, for a wedding', 14000, 5,
    'New: the needle. A stitched line pulls the cloth tight and leaves a thin white track. Drag from point to point.',
    [H, V], times(4, [wingA, wingB, wingC, wingD])),
  order('Compound', 'Baba Tunde, for his brother', 16000, 5,
    'Stitches and a knot together.',
    [H, V, D], times(4, [rayA, rayB, heart])),
  order('One frame', 'Mama Kike, who wants it signed', 18000, 6,
    'New: starch paste. It stays on the one face you brush it on, so it marks one corner and not the others. Fold, tie the knot, then brush a frame on top.',
    [H, V], times(4, [pupil, mark])),
  order('Her own name', 'The chief’s wife', 22000, 6,
    'Paste on the open cloth first. Then fold and tie the rest.',
    [H, V], times(4, [sign, corner])),
]

// A small repeatable random source, so everyone gets the same cloth on a day.
function seeded(text) {
  let h = 1779033703 ^ text.length
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    h ^= h >>> 16
    return (h >>> 0) / 4294967296
  }
}

export function today() {
  return new Date().toISOString().slice(0, 10)
}

// A cloth made up from a seed. Ones that come out nearly blank or mostly
// white are passed over for the next one.
function invent(seedText) {
  for (let turn = 0; ; turn++) {
    const made = attempt(turn ? `${seedText} #${turn}` : seedText)
    const cloth = dyeLevels(made.folds, made.dips, 48)
    const white = cloth.reduce((sum, v) => sum + (1 - v), 0) / cloth.length
    if ((white > 0.03 && white < 0.3) || turn > 20) return made
  }
}

// A few folds, then resists on the packet.
function attempt(seedText) {
  const rnd = seeded(seedText)
  const pick = (list) => list[Math.floor(rnd() * list.length)]
  let poly = SQUARE
  const folds = []
  const count = 2 + (rnd() < 0.65 ? 1 : 0) + (rnd() < 0.2 ? 1 : 0)
  for (let i = 0; i < count; i++) {
    const f = pick(neatFolds(poly))
    folds.push(f)
    poly = clip(poly, f)
  }
  const xs = poly.map((p) => p[0])
  const ys = poly.map((p) => p[1])
  const spot = (margin) => {
    for (let tries = 0; tries < 200; tries++) {
      const x = Math.round((Math.min(...xs) + rnd() * (Math.max(...xs) - Math.min(...xs))) * 32) / 32
      const y = Math.round((Math.min(...ys) + rnd() * (Math.max(...ys) - Math.min(...ys))) * 32) / 32
      const clear = [[margin, 0], [-margin, 0], [0, margin], [0, -margin]].every(([dx, dy]) => inside(poly, [x + dx, y + dy]))
      if (clear) return [x, y]
    }
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
  }
  const stay = []
  const leave = []
  // knots keep clear of each other, so each can be tied and untied by itself
  const knots = []
  const newKnot = (r) => {
    for (let tries = 0; tries < 40; tries++) {
      const at = spot(r > 0.06 ? 0.04 : 0.02)
      if (knots.every((k) => Math.hypot(k.q[0] - at[0], k.q[1] - at[1]) > k.r + r + 0.01)) {
        knots.push(knot(at[0], at[1], r))
        return knots[knots.length - 1]
      }
    }
    return null
  }
  stay.push(newKnot(rnd() < 0.5 ? 0.085 : 0.05))
  const kind = rnd()
  if (kind < 0.35) {
    const seg = chord(poly, spot(0.02), pick([[1, 0], [0, 1], [S, S], [S, -S]]))
    if (seg && Math.hypot(seg[1][0] - seg[0][0], seg[1][1] - seg[0][1]) > 0.1) stay.push(cord(seg[0][0], seg[0][1], seg[1][0], seg[1][1]))
  } else if (kind < 0.75) {
    const a = spot(0.02)
    const b = spot(0.02)
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.08) stay.push(stitch(a[0], a[1], b[0], b[1]))
  }
  const second = newKnot(0.05)
  if (second) (rnd() < 0.5 ? leave : stay).push(second)
  if (rnd() < 0.4) {
    const third = newKnot(0.05)
    if (third) leave.push(third)
  }
  const resists = stay.length + leave.length
  return {
    folds,
    dips: [[...stay, ...leave], [...stay, ...leave], stay, stay],
    recipe: `${folds.length} folds and ${resists} resists${leave.length ? ', some untied after two dips' : ''}.`,
  }
}

// The cloth of the day: the same for everyone on a date.
export function dailyOrder(date = today()) {
  const made = invent('indigo-yard ' + date)
  return {
    name: 'Cloth of the day',
    customer: date,
    price: 15000,
    tools: 5,
    note: `${made.recipe} The same cloth for everyone today.`,
    folds: made.folds,
    dips: made.dips,
    daily: date,
  }
}

// Passers-by who come once the day book is filled. They never run out.
const walkInPrice = (n) => 15000 + 500 * Math.min(n, 30)
export function walkIn(n) {
  const made = invent('walk-in ' + n)
  return {
    name: `Walk-in ${n}`,
    customer: 'A passer-by, with a cloth she saw',
    price: walkInPrice(n),
    tools: 5,
    note: `No recipe this time. ${made.recipe}`,
    folds: made.folds,
    dips: made.dips,
    walkIn: n,
  }
}

export const orderAt = (i) => (i < ORDERS.length ? ORDERS[i] : walkIn(i - ORDERS.length + 1))

export function priceOf(name) {
  const listed = ORDERS.find((o) => o.name === name)
  if (listed) return listed.price
  const n = /^Walk-in (\d+)$/.exec(name)
  return n ? walkInPrice(+n[1]) : 0
}
