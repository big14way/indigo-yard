import test from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { SQUARE, chord, clip, foldPoint } from '../src/fold.js'
import { dyeLevels, judge, match, matchAnyWay } from '../src/dye.js'
import { ORDERS, dailyOrder, orderAt, priceOf, walkIn } from '../src/orders.js'
import { FEATS, earnedFeats } from '../src/feats.js'

const light = (lv) => lv.reduce((sum, v) => sum + (1 - v), 0) / lv.length

test('every order makes a cloth with a pattern on it', () => {
  for (const o of ORDERS) {
    const lv = dyeLevels(o.folds, o.dips, 64)
    assert.ok(light(lv) > 0.01 && light(lv) < 0.6, `${o.name}: ${light(lv)}`)
    assert.ok(match(lv, dyeLevels(o.folds, o.dips, 64)) > 0.999)
  }
})

test('every resist in an order sits on the folded packet', () => {
  for (const o of ORDERS) {
    for (const tie of new Set(o.dips.flat())) {
      if (tie.type === 'paste') continue // paste is placed on the cloth, not the packet
      for (const p of tie.q ? [tie.q] : [tie.a, tie.b]) {
        const f = foldPoint(o.folds, p[0], p[1], {})
        assert.ok(Math.hypot(f.x - p[0], f.y - p[1]) < 1e-9, `${o.name}: ${tie.type} at ${p}`)
      }
    }
  }
})

// The same recipe as the yard's tools make it: two knot sizes, one cord width,
// and a cord that always runs right across the packet.
function byHand(o) {
  let poly = SQUARE
  for (const f of o.folds) poly = clip(poly, f)
  const seen = new Map()
  const hand = (t) => {
    if (seen.has(t)) return seen.get(t)
    let made = t
    if (t.type === 'knot') made = { ...t, r: t.r > 0.0675 ? 0.085 : 0.05 }
    if (t.type === 'cord') {
      const len = Math.hypot(t.b[0] - t.a[0], t.b[1] - t.a[1])
      const seg = chord(poly, t.a, [(t.b[0] - t.a[0]) / len, (t.b[1] - t.a[1]) / len])
      made = { type: 'cord', a: seg[0], b: seg[1], w: 0.018 }
    }
    seen.set(t, made)
    return made
  }
  return o.dips.map((d) => d.map(hand))
}

test('every order can be made in full with the tools in the yard', () => {
  const all = [...ORDERS, ...Array.from({ length: 30 }, (_, i) => walkIn(i + 1)), dailyOrder('2026-12-11'), dailyOrder('2027-02-03')]
  for (const o of all) {
    const score = matchAnyWay(dyeLevels(o.folds, byHand(o), 64), dyeLevels(o.folds, o.dips, 64))
    assert.ok(score >= 0.97, `${o.name}: ${score}`)
  }
})

test('a knot a little out of place pays in part, one well out does not pay', () => {
  const moons = ORDERS[0]
  const want = dyeLevels(moons.folds, moons.dips, 64)
  const out = (steps) => matchAnyWay(dyeLevels(moons.folds, moons.dips.map((d) => d.map((t) => ({ ...t, q: [t.q[0] + steps / 32, t.q[1]] }))), 64), want)
  assert.ok(out(1) >= 0.9, `one step: ${out(1)}`)
  assert.ok(out(2) >= 0.75 && out(2) < 0.9, `two steps: ${out(2)}`)
  assert.ok(out(3) < 0.6, `three steps: ${out(3)}`)
})

test('the wrong cloth never earns two stars', () => {
  const cloths = ORDERS.map((o) => dyeLevels(o.folds, o.dips, 64))
  for (let i = 0; i < cloths.length; i++) {
    for (let j = 0; j < cloths.length; j++) {
      if (i !== j) assert.ok(matchAnyWay(cloths[i], cloths[j]) < 0.75, `${ORDERS[i].name} for ${ORDERS[j].name}`)
    }
  }
})

test('a lazy cloth earns nothing, a pale one earns less, and the judge says why', () => {
  for (const o of [...ORDERS, walkIn(1), walkIn(2), walkIn(3)]) {
    const want = dyeLevels(o.folds, o.dips, 64)
    for (const dips of [0, 1, 2, 4]) {
      const plain = dyeLevels([], Array.from({ length: dips }, () => []), 64)
      assert.ok(matchAnyWay(plain, want) < 0.6, `${o.name}: plain cloth, ${dips} dips`)
    }
    const half = judge(dyeLevels(o.folds, o.dips.slice(0, 2), 64), want)
    assert.ok(half.score < 0.75 && half.pale, `${o.name}: two dips of four scored ${half.score}`)
  }
  const moons = ORDERS[0]
  const ringed = ORDERS[6]
  const shade = judge(dyeLevels(moons.folds, moons.dips, 64), dyeLevels(ringed.folds, ringed.dips, 64))
  assert.ok(shade.right > 0.9 && shade.found > 0.9 && shade.tone < 0.85)
  assert.ok(Math.abs(shade.blues[0] - shade.blues[1]) > Math.abs(shade.whites[0] - shade.whites[1]) * 0.6)
  const small = judge(dyeLevels(moons.folds, moons.dips.map(() => [{ type: 'knot', q: [0.25, 0.25], r: 0.05 }]), 64), dyeLevels(moons.folds, moons.dips, 64))
  assert.ok(small.tone < 0.85 && small.whites[0] < small.whites[1])
  assert.ok(Math.abs(small.blues[0] - small.blues[1]) < Math.abs(small.whites[0] - small.whites[1]) * 0.6)
})

test('the cloth of the day is the same all day and changes with the date', () => {
  const a = dailyOrder('2026-12-11')
  const b = dailyOrder('2026-12-11')
  const c = dailyOrder('2026-12-12')
  const cloth = (o) => dyeLevels(o.folds, o.dips, 64)
  assert.ok(match(cloth(a), cloth(b)) > 0.999)
  assert.ok(match(cloth(a), cloth(c)) < 0.95)
  for (let d = 1; d <= 28; d++) {
    const o = dailyOrder(`2027-01-${String(d).padStart(2, '0')}`)
    assert.ok(light(cloth(o)) > 0.004, `${o.customer} is blank`)
  }
})

test('walk-in customers keep coming with cloths that have a pattern', () => {
  assert.equal(orderAt(ORDERS.length).name, 'Walk-in 1')
  assert.equal(priceOf('Walk-in 3'), 16500)
  assert.equal(priceOf(ORDERS[0].name), ORDERS[0].price)
  for (let n = 1; n <= 40; n++) {
    const o = walkIn(n)
    const lv = dyeLevels(o.folds, o.dips, 64)
    assert.ok(light(lv) > 0.02 && light(lv) < 0.35, `${o.name}: ${light(lv)}`)
    const knots = [...new Set(o.dips.flat())].filter((t) => t.type === 'knot')
    for (const a of knots) for (const b of knots) if (a !== b) assert.ok(Math.hypot(a.q[0] - b.q[0], a.q[1] - b.q[1]) > a.r + b.r, `${o.name}: knots overlap`)
    for (const tie of new Set(o.dips.flat())) {
      for (const p of tie.q ? [tie.q] : [tie.a, tie.b]) {
        const f = foldPoint(o.folds, p[0], p[1], {})
        assert.ok(Math.hypot(f.x - p[0], f.y - p[1]) < 1e-6, `${o.name}: ${tie.type} off the packet`)
      }
    }
  }
})

test('feats match the manifest and are earned at the right moments', () => {
  const manifest = JSON.parse(readFileSync(new URL('../opengame.json', import.meta.url), 'utf8'))
  assert.deepEqual(manifest.achievements, FEATS.map(({ id, title, description }) => ({ id, title, description })))
  const save = { best: {}, daily: {}, own: false }
  assert.deepEqual(earnedFeats(save), [])
  save.best['Four moons'] = 70
  assert.deepEqual(earnedFeats(save), ['first_cloth'])
  save.best['Ringed moons'] = 95
  save.best['Bird tracks'] = 90
  save.best['One frame'] = 100
  assert.deepEqual(earnedFeats(save), ['first_cloth', 'full_price', 'pale_and_deep', 'needlework', 'starch'])
  for (const o of ORDERS) save.best[o.name] = 100
  for (let n = 1; n <= 5; n++) save.best[`Walk-in ${n}`] = 60
  save.daily['2026-12-11'] = 92
  save.own = true
  assert.equal(earnedFeats(save).length, FEATS.length)
})
