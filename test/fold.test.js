import test from 'node:test'
import assert from 'node:assert/strict'
import { SQUARE, clip, foldPoint, neatFolds, inside, topFace } from '../src/fold.js'
import { dyeLevels, match, matchAnyWay } from '../src/dye.js'

const H = { c: [0.5, 0.5], n: [1, 0] }
const V = { c: [0.5, 0.5], n: [0, 1] }

test('a square can be folded four ways, a half-sheet two ways', () => {
  assert.equal(neatFolds(SQUARE).length, 4)
  assert.equal(neatFolds(clip(SQUARE, H)).length, 2)
})

test('a diagonal fold leaves a triangle with one neat fold', () => {
  const tri = clip(SQUARE, { c: [0.5, 0.5], n: [Math.SQRT1_2, -Math.SQRT1_2] })
  assert.equal(tri.length, 3)
  assert.equal(neatFolds(tri).length, 1)
})

test('folding in half twice stacks four layers on one quarter', () => {
  const layers = new Set()
  for (const [u, v] of [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]) {
    const p = foldPoint([H, V], u, v, {})
    assert.ok(Math.abs(p.x - 0.2) < 1e-9 && Math.abs(p.y - 0.2) < 1e-9)
    assert.equal(p.stack, 4)
    layers.add(p.layer)
  }
  assert.equal(layers.size, 4)
  assert.ok(inside(clip(clip(SQUARE, H), V), [0.2, 0.2]))
})

test('one knot on a quarter-folded cloth leaves four light circles', () => {
  const knot = { type: 'knot', q: [0.25, 0.25], r: 0.08 }
  const size = 64
  const lv = dyeLevels([H, V], [[knot], [knot], [knot], [knot]], size)
  const at = (u, v) => lv[Math.floor(v * size) * size + Math.floor(u * size)]
  for (const [u, v] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) assert.ok(at(u, v) < 0.1)
  assert.ok(at(0.5, 0.5) > 0.9)
  assert.ok(match(lv, lv) > 0.999)
  assert.ok(match(lv, dyeLevels([], [[], [], [], []], size)) < 0.05)
  const near = { ...knot, q: [0.28, 0.25] }
  const far = { ...knot, q: [0.4, 0.4] }
  const small = { ...knot, r: 0.05 }
  const score = (k) => match(dyeLevels([H, V], [[k], [k], [k], [k]], size), lv)
  assert.ok(score(near) > 0.95)
  assert.ok(score(far) < 0.3)
  assert.ok(score(small) > 0.6 && score(small) < 0.9)
})

test('the top face of a packet is the cloth that the last fold laid there', () => {
  const D = { c: [0.25, 0.25], n: [Math.SQRT1_2, -Math.SQRT1_2] }
  for (const folds of [[], [H], [H, V], [H, V, D]]) {
    const p = [0.1, 0.3]
    const uv = topFace(folds, p)
    const back = foldPoint(folds, uv[0], uv[1], {})
    assert.ok(Math.hypot(back.x - p[0], back.y - p[1]) < 1e-9)
    assert.equal(back.layer, back.stack - 1)
  }
})

test('a cloth turned a quarter still matches', () => {
  const paste = { type: 'paste', pts: [[0.2, 0.2], [0.4, 0.2], [0.4, 0.3]], r: 0.03 }
  const turned = { type: 'paste', pts: [[0.8, 0.2], [0.8, 0.4], [0.7, 0.4]], r: 0.03 }
  const a = dyeLevels([], [[paste], [paste], [paste], [paste]], 64)
  const b = dyeLevels([], [[turned], [turned], [turned], [turned]], 64)
  assert.ok(match(a, b) < 0.3)
  assert.ok(matchAnyWay(a, b) > 0.9)
})
