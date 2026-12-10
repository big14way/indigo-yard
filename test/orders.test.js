import test from 'node:test'
import assert from 'node:assert/strict'
import { foldPoint } from '../src/fold.js'
import { dyeLevels, match } from '../src/dye.js'
import { ORDERS, dailyOrder, orderAt, priceOf, walkIn } from '../src/orders.js'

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

test('no two orders ask for the same cloth', () => {
  const cloths = ORDERS.map((o) => dyeLevels(o.folds, o.dips, 64))
  for (let i = 0; i < cloths.length; i++) {
    for (let j = i + 1; j < cloths.length; j++) {
      assert.ok(match(cloths[i], cloths[j]) < 0.9, `${ORDERS[i].name} and ${ORDERS[j].name}`)
    }
  }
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
    assert.ok(light(lv) > 0.004 && light(lv) < 0.7, `${o.name}: ${light(lv)}`)
    for (const tie of new Set(o.dips.flat())) {
      for (const p of tie.q ? [tie.q] : [tie.a, tie.b]) {
        const f = foldPoint(o.folds, p[0], p[1], {})
        assert.ok(Math.hypot(f.x - p[0], f.y - p[1]) < 1e-6, `${o.name}: ${tie.type} off the packet`)
      }
    }
  }
})
