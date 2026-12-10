// Things worth marking along the way. The ids and words here are the same
// ones opengame.json declares, so the game's page can show them.

import { ORDERS } from './orders.js'

const stars = (pct) => (pct >= 90 ? 3 : pct >= 75 ? 2 : pct >= 60 ? 1 : 0)
const best = (save, o) => save.best[o.name] || 0
const uses = (o, type) => o.dips.flat().some((t) => t.type === type)
const shaded = (o) => o.dips.some((d) => d.length !== o.dips[0].length || d.some((t, i) => t !== o.dips[0][i]))

export const FEATS = [
  { id: 'first_cloth', title: 'First cloth', description: 'Fill your first order.', done: (s) => ORDERS.some((o) => best(s, o) >= 60) },
  { id: 'full_price', title: 'Full price', description: 'Make a cloth just as it was asked for.', done: (s) => ORDERS.some((o) => best(s, o) >= 90) },
  { id: 'pale_and_deep', title: 'Pale and deep', description: 'Get full price for a cloth with two shades of blue.', done: (s) => ORDERS.some((o) => shaded(o) && best(s, o) >= 90) },
  { id: 'needlework', title: 'Needlework', description: 'Get full price for a stitched cloth.', done: (s) => ORDERS.some((o) => uses(o, 'stitch') && best(s, o) >= 90) },
  { id: 'starch', title: 'Starch and brush', description: 'Get full price for a cloth marked with paste.', done: (s) => ORDERS.some((o) => uses(o, 'paste') && best(s, o) >= 90) },
  { id: 'day_book', title: 'Day book filled', description: 'Fill all thirteen orders.', done: (s) => ORDERS.every((o) => best(s, o) >= 60) },
  { id: 'every_one_right', title: 'Every one right', description: 'Get full price for all thirteen orders.', done: (s) => ORDERS.every((o) => best(s, o) >= 90) },
  { id: 'word_gets_round', title: 'Word gets round', description: 'Serve five walk-in customers.', done: (s) => Object.entries(s.best).filter(([name, pct]) => name.startsWith('Walk-in ') && pct >= 60).length >= 5 },
  { id: 'cloth_of_the_day', title: 'Cloth of the day', description: 'Match the cloth of the day at full price.', done: (s) => Object.values(s.daily).some((pct) => pct >= 90) },
  { id: 'own_hand', title: 'Your own hand', description: 'Hang a cloth of your own design on the line.', done: (s) => !!s.own },
]

// The feats a save has earned.
export const earnedFeats = (save) => FEATS.filter((f) => f.done(save)).map((f) => f.id)
