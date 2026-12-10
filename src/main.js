import * as THREE from 'three'
import { SQUARE, centroid, chord, clip, creaseAt, foldPoint, inside, neatFolds, side, topFace } from './fold.js'
import { FULL_DIPS, dyeLevels, dyeRows, judge, paintCloth } from './dye.js'
import { ORDERS, TOOLS, dailyOrder, orderAt, priceOf } from './orders.js'
import { buildYard } from './yard.js'
import * as sound from './sound.js'
import * as platform from './platform.js'
import { FEATS, earnedFeats } from './feats.js'

const CL = 1.6 // cloth edge, world units
const SEG = 96 // cloth mesh squares per side
const TH = 0.0055 // height of one layer of cotton
const TEX = 512 // dye texture size
const MAX_DIPS = 6
const POT = new THREE.Vector3(2.2, 0, -1.3)
const POT_SCALE = 0.85
const LIQUID_Y = 0.78 // inside the pot, before scaling
const LIFT = 1.25 // carried above the rim
const SUNK = LIQUID_Y * POT_SCALE - 0.55 // under the surface

const $ = (id) => document.getElementById(id)
const naira = (n) => '₦' + n.toLocaleString('en-NG')
const starsFor = (pct) => (pct >= 90 ? 3 : pct >= 75 ? 2 : pct >= 60 ? 1 : 0)
const payFor = (price, pct) => Math.round((price * [0, 0.4, 0.7, 1][starsFor(pct)]) / 100) * 100
const starText = (n) => '★'.repeat(n) + '☆'.repeat(3 - n)

// ---------- what the player has earned, kept in the browser ----------

const KEY = 'indigo-yard-1'
const save = { best: {}, daily: {}, muted: false, line: [], feats: {}, own: false }
try {
  Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {})
} catch {}
function keep() {
  try {
    localStorage.setItem(KEY, JSON.stringify(save))
  } catch {}
}

// Feats: shown once in the yard when earned, and passed to the page the game is on.
const toasts = []
function toast(title, text) {
  toasts.push([title, text])
  if (toasts.length === 1) nextToast()
}
function nextToast() {
  const box = $('toast')
  if (!toasts.length) return
  const [title, text] = toasts[0]
  box.replaceChildren(Object.assign(document.createElement('b'), { textContent: title }), Object.assign(document.createElement('span'), { textContent: text }))
  box.classList.add('show')
  setTimeout(() => box.classList.remove('show'), 3600)
  setTimeout(() => {
    toasts.shift()
    nextToast()
  }, 4100)
}
function feats(quiet = false) {
  if (!save.feats || typeof save.feats !== 'object') save.feats = {}
  for (const id of earnedFeats(save)) {
    if (!save.feats[id]) {
      save.feats[id] = 1
      const f = FEATS.find((x) => x.id === id)
      if (!quiet) toast(f.title, f.description)
    }
    if (save.feats[id] === 1) platform.unlock(id).then((ok) => {
      if (!ok) return
      save.feats[id] = 2
      keep()
    })
  }
  keep()
}

// The player's cloths stay on the line between visits, as small pictures.
function hangOut() {
  if (!Array.isArray(save.line)) save.line = []
  // the first place none of the player's cloths has; when the line is full of them, the oldest comes down
  let slot = 0
  while (slot < yardScene.slots && save.line.some((c) => c.slot === slot)) slot++
  if (slot >= yardScene.slots) slot = save.line[0].slot
  yardScene.hang(dryCanvas, slot)
  const small = document.createElement('canvas')
  small.width = small.height = 160
  small.getContext('2d').drawImage(dryCanvas, 0, 0, 160, 160)
  save.line = save.line.filter((c) => c.slot !== slot)
  save.line.push({ slot, picture: small.toDataURL('image/jpeg', 0.85) })
  keep()
}
const bestOf = (order) => (order.daily ? save.daily[order.daily] : save.best[order.name]) || 0
const unlocked = (i) => i === 0 || bestOf(orderAt(i - 1)) >= 60
function earned() {
  let sum = 0
  for (const [name, pct] of Object.entries(save.best)) sum += payFor(priceOf(name), pct)
  for (const pct of Object.values(save.daily)) sum += payFor(15000, pct)
  return sum
}

const yard = {
  mode: 'orders', // orders, daily or free
  index: 0,
  order: null,
  folds: [],
  poly: SQUARE,
  active: null, // the fold being made: { c, n, theta }
  ties: [],
  dips: [], // one list of resists per dip
  tool: 'fold',
  busy: false,
  revealed: false,
  started: false,
}

// ---------- scene ----------

const canvas = $('yard')
let renderer
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
} catch (err) {
  $('title-in').querySelector('p').textContent = 'The yard could not be drawn. This game needs WebGL, which this browser has turned off or does not have.'
  $('begin').style.display = 'none'
  throw err
}
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.0

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 90)
const LOOK = new THREE.Vector3(1.0, 0.2, -1.0)
const PITCH = (39 * Math.PI) / 180

const yardScene = buildYard(scene, { clothSize: CL, potAt: POT, potScale: POT_SCALE, liquidY: LIQUID_Y })
const { ripples } = yardScene

// ---------- cloth ----------

const dyeCanvas = document.createElement('canvas')
dyeCanvas.width = dyeCanvas.height = TEX
const dyeCtx = dyeCanvas.getContext('2d')
const dyeTex = new THREE.CanvasTexture(dyeCanvas)
dyeTex.colorSpace = THREE.SRGBColorSpace
dyeTex.flipY = false
dyeTex.anisotropy = 8

const geo = new THREE.BufferGeometry()
{
  const n = SEG + 1
  const uv = new Float32Array(n * n * 2)
  const idx = []
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      uv[(j * n + i) * 2] = i / SEG
      uv[(j * n + i) * 2 + 1] = j / SEG
      if (i < SEG && j < SEG) {
        const a = j * n + i
        idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1)
      }
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setIndex(idx)
}
const clothMat = new THREE.MeshStandardMaterial({ map: dyeTex, roughness: 0.93, side: THREE.DoubleSide })
const cloth = new THREE.Mesh(geo, clothMat)
cloth.castShadow = true
cloth.frustumCulled = false
const tieGroup = new THREE.Group()
const clothGroup = new THREE.Group()
clothGroup.add(cloth, tieGroup)
scene.add(clothGroup)

const guide = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
  new THREE.LineDashedMaterial({ color: 0xfff1c9, dashSize: 0.05, gapSize: 0.035, transparent: true, opacity: 0.9, depthTest: false }),
)
guide.visible = false
guide.renderOrder = 5
scene.add(guide)

const ghost = new THREE.Mesh(
  new THREE.RingGeometry(0.88, 1, 48),
  new THREE.MeshBasicMaterial({ color: 0xfff1c9, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }),
)
ghost.rotation.x = -Math.PI / 2
ghost.visible = false
ghost.renderOrder = 6
scene.add(ghost)

let dirty = true
const P = {}

function layout() {
  const pos = geo.attributes.position.array
  const a = yard.active
  const cos = a ? Math.cos(a.theta) : 1
  const sin = a ? Math.sin(a.theta) : 0
  let k = 0
  for (let j = 0; j <= SEG; j++) {
    for (let i = 0; i <= SEG; i++) {
      foldPoint(yard.folds, i / SEG, j / SEG, P)
      let x = P.x
      let y = P.y
      let h = P.layer * TH
      if (a) {
        const d = (x - a.c[0]) * a.n[0] + (y - a.c[1]) * a.n[1]
        if (d > 0) {
          x += a.n[0] * d * (cos - 1)
          y += a.n[1] * d * (cos - 1)
          const top = P.stack + (P.stack - 1 - P.layer)
          // the flap swings over on its hinge and sags a little, as cotton does
          h = (P.layer + (top - P.layer) * (a.theta / Math.PI)) * TH + d * sin * CL * (1 - 0.18 * sin)
        }
      }
      pos[k++] = (x - 0.5) * CL
      pos[k++] = h
      pos[k++] = (y - 0.5) * CL
    }
  }
  geo.attributes.position.needsUpdate = true
  geo.computeVertexNormals()
  dirty = false
}

// The cloth as it will be once dry, and as it looks straight out of the vat.
const dryCanvas = document.createElement('canvas')
const freshCanvas = document.createElement('canvas')
dryCanvas.width = dryCanvas.height = freshCanvas.width = freshCanvas.height = TEX
let airing = 1 // 0 just out of the vat, 1 fully blue

function repaint() {
  paintCloth(dryCanvas.getContext('2d'), dyeLevels(yard.folds, yard.dips, TEX), TEX)
  airing = 1
  dyeCtx.drawImage(dryCanvas, 0, 0)
  dyeTex.needsUpdate = true
}

// Working out a dip takes a moment, so it is done a few rows a frame while
// the cloth is on its way to the vat.
let dyeJob = null
function startDye(dips) {
  return new Promise((done) => {
    dyeJob = { folds: yard.folds.slice(), dips, levels: new Float32Array(TEX * TEX), row: 0, done }
  })
}
function work() {
  if (!dyeJob) return
  const t0 = performance.now()
  while (dyeJob.row < TEX && performance.now() - t0 < 6) {
    const to = Math.min(TEX, dyeJob.row + 16)
    dyeRows(dyeJob.folds, dyeJob.dips, TEX, dyeJob.levels, dyeJob.row, to)
    dyeJob.row = to
  }
  if (dyeJob.row >= TEX) {
    const job = dyeJob
    dyeJob = null
    job.done(job.levels)
  }
}

function air(dt) {
  if (airing >= 1) return
  airing = Math.min(1, airing + dt / 1.9)
  dyeCtx.globalAlpha = 1
  dyeCtx.drawImage(freshCanvas, 0, 0)
  dyeCtx.globalAlpha = smooth(Math.max(0, airing))
  dyeCtx.drawImage(dryCanvas, 0, 0)
  dyeCtx.globalAlpha = 1
  dyeTex.needsUpdate = true
}

const stackHeight = () => 2 ** yard.folds.length * TH
const world = (q, y = 0) => new THREE.Vector3((q[0] - 0.5) * CL, y, (q[1] - 0.5) * CL)

// Where a spot of the open cloth lies on the packet, if it faces up.
function onTop(uv) {
  foldPoint(yard.folds, uv[0], uv[1], P)
  return P.layer === P.stack - 1 ? [P.x, P.y] : null
}

const RAFFIA = new THREE.MeshStandardMaterial({ color: 0xcfa866, roughness: 0.8 })
const THREAD = new THREE.MeshStandardMaterial({ color: 0xf4ecd8, roughness: 0.7 })
const UP = new THREE.Vector3(0, 1, 0)
const DYED = [0xe9e1cc, 0x7f9bc9, 0x4a6eae, 0x2c4687, 0x18285e, 0x121c49, 0x0f173d]
const PASTE = [0xf3e3b0, 0xc9c9b4, 0xaab3b8, 0x959fb0, 0x8a94a8, 0x838da3, 0x7e889f]

function rod(a, b, radius, material) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), 8), material)
  m.position.copy(a).lerp(b, 0.5)
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize())
  m.castShadow = true
  return m
}

function showTies() {
  for (const m of tieGroup.children) m.traverse((o) => o.geometry?.dispose())
  tieGroup.clear()
  const top = stackHeight()
  const shade = Math.min(yard.dips.length, DYED.length - 1)
  const skin = new THREE.MeshStandardMaterial({ color: DYED[shade], roughness: 0.95 })
  const starch = new THREE.MeshStandardMaterial({ color: PASTE[shade], roughness: 0.6 })
  for (const tie of yard.ties) {
    if (tie.type === 'knot') {
      const r = tie.r * CL
      const g = new THREE.Group()
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), skin)
      bulb.scale.set(r * 0.86, r * 0.7, r * 0.86)
      bulb.position.y = r * 0.42
      bulb.castShadow = true
      g.add(bulb)
      for (const [k, y, w] of [
        [0.8, 0.014, 0.013],
        [0.83, 0.034, 0.011],
      ]) {
        const band = new THREE.Mesh(new THREE.TorusGeometry(r * k, w, 8, 32), RAFFIA)
        band.rotation.x = Math.PI / 2
        band.position.y = y
        g.add(band)
      }
      g.position.copy(world(tie.q, top))
      tieGroup.add(g)
    } else if (tie.type === 'cord') {
      const a = world(tie.a, top + 0.012)
      const b = world(tie.b, top + 0.012)
      const across = new THREE.Vector3(b.z - a.z, 0, a.x - b.x).normalize()
      for (const off of [-0.011, 0.011]) {
        const shift = across.clone().multiplyScalar(off)
        tieGroup.add(rod(a.clone().add(shift), b.clone().add(shift), 0.011, RAFFIA))
      }
    } else if (tie.type === 'stitch') {
      // running stitches: short lengths of thread with gaps between
      const a = world(tie.a, top + 0.006)
      const b = world(tie.b, top + 0.006)
      const n = Math.max(2, Math.round(a.distanceTo(b) / 0.07))
      for (let i = 0; i < n; i++) {
        tieGroup.add(rod(a.clone().lerp(b, (i + 0.15) / n), a.clone().lerp(b, (i + 0.85) / n), 0.011, THREAD))
      }
    } else {
      const y = top + 0.003
      const pts = tie.pts.map(onTop)
      pts.forEach((q, i) => {
        if (!q) return
        const dab = new THREE.Mesh(new THREE.CircleGeometry(tie.r * CL, 20), starch)
        dab.rotation.x = -Math.PI / 2
        dab.position.copy(world(q, y))
        tieGroup.add(dab)
        const next = pts[i + 1]
        if (!next) return
        const a = world(q, y)
        const b = world(next, y)
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(a.distanceTo(b), tie.r * CL * 2), starch)
        strip.rotation.set(-Math.PI / 2, 0, -Math.atan2(b.z - a.z, b.x - a.x))
        strip.position.copy(a).lerp(b, 0.5)
        tieGroup.add(strip)
      })
    }
  }
}

// ---------- pointer ----------

const ray = new THREE.Raycaster()
const table = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const hit = new THREE.Vector3()

function clothPoint(ev) {
  const r = canvas.getBoundingClientRect()
  ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera)
  table.constant = -stackHeight()
  if (!ray.ray.intersectPlane(table, hit)) return null
  return [hit.x / CL + 0.5, hit.z / CL + 0.5]
}

function nearSegment(p, a, b) {
  const bx = b[0] - a[0]
  const by = b[1] - a[1]
  const k = Math.min(1, Math.max(0, ((p[0] - a[0]) * bx + (p[1] - a[1]) * by) / (bx * bx + by * by || 1)))
  return Math.hypot(p[0] - a[0] - bx * k, p[1] - a[1] - by * k)
}

function tieAt(p, only = null) {
  for (let i = yard.ties.length - 1; i >= 0; i--) {
    const t = yard.ties[i]
    if (only && t.type !== only) continue
    if (t.type === 'knot') {
      if (Math.hypot(p[0] - t.q[0], p[1] - t.q[1]) < t.r) return i
    } else if (t.type === 'paste') {
      const pts = t.pts.map(onTop)
      const near = pts.some((q, k) => q && (Math.hypot(p[0] - q[0], p[1] - q[1]) < t.r + 0.01 || (pts[k + 1] && nearSegment(p, q, pts[k + 1]) < t.r + 0.01)))
      if (near) return i
    } else if (nearSegment(p, t.a, t.b) < 0.028) return i
  }
  return -1
}

let drag = null

// Resists land on a fine grid, so the same intent gives the same cloth.
const GRID = 32
const snap = (p) => [Math.round(p[0] * GRID) / GRID, Math.round(p[1] * GRID) / GRID]
function snapDir(dx, dy) {
  const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
  return [Math.cos(a), Math.sin(a)]
}
const knotSize = () => (yard.tool === 'bigknot' ? 0.085 : 0.05)
const idle = () => yard.started && !yard.busy && !yard.revealed

canvas.addEventListener('pointerdown', (ev) => {
  if (!idle() || ev.button !== 0) return
  const p = clothPoint(ev)
  if (!p || !inside(yard.poly, p)) return
  canvas.setPointerCapture(ev.pointerId)
  ghost.visible = false
  if (yard.tool === 'fold') {
    if (yard.dips.length) return refuse('The cloth is wet now. Tie, dip again, or unfold it.')
    if (yard.ties.some((t) => t.type !== 'paste')) return refuse('Untie the cloth before you fold it again.')
    const options = []
    for (const f of neatFolds(yard.poly)) {
      const s = side(p, f)
      if (Math.abs(s) < 0.012) continue
      options.push({ c: f.c, n: s > 0 ? f.n : [-f.n[0], -f.n[1]], reach: Math.abs(s) })
    }
    drag = { kind: 'fold', p0: p, options }
    return
  }
  // a click on a resist takes it off. With the cord or the needle that waits
  // for the hand to lift, so a line can start where another one ends; the
  // brush paints over paste instead
  // and a knot can be tied over a cord, a stitch or paste
  const knots = yard.tool === 'knot' || yard.tool === 'bigknot'
  const old = tieAt(p, knots ? 'knot' : null)
  const lines = yard.tool === 'cord' || yard.tool === 'stitch'
  if (old >= 0 && !lines && !(yard.tool === 'paste' && yard.ties[old].type === 'paste')) return untie(yard.ties[old])
  const under = old >= 0 ? yard.ties[old] : null
  if (yard.tool === 'cord') drag = { kind: 'cord', a: snap(p), b: p, under }
  else if (yard.tool === 'stitch') drag = { kind: 'stitch', a: snap(p), b: snap(p), under }
  else if (yard.tool === 'paste') {
    const tie = { type: 'paste', pts: [topFace(yard.folds, snap(p))], r: 0.025 }
    yard.ties.push(tie)
    drag = { kind: 'paste', tie, last: snap(p) }
    sound.brush()
    showTies()
    refresh()
  } else {
    yard.ties.push({ type: 'knot', q: snap(p), r: knotSize() })
    sound.tie()
    showTies()
    refresh()
  }
})

canvas.addEventListener('pointermove', (ev) => {
  const p = clothPoint(ev)
  if (!drag) return hover(p)
  if (!p) return
  if (drag.kind === 'fold') {
    const dx = p[0] - drag.p0[0]
    const dy = p[1] - drag.p0[1]
    // the fold whose direction is closest to the way the hand is moving
    const len = Math.hypot(dx, dy)
    let best = null
    let aim = 0.55
    for (const o of drag.options) {
      const a = -(dx * o.n[0] + dy * o.n[1]) / (len || 1)
      if (a > aim) {
        best = o
        aim = a
      }
    }
    const most = best && len > 0.015 ? (aim * len) / (2 * best.reach) : 0
    yard.active = most > 0 ? { c: best.c, n: best.n, theta: Math.min(1, most) * Math.PI } : null
    dirty = true
    showGuide(yard.active ? chord(yard.poly, yard.active.c, [-yard.active.n[1], yard.active.n[0]]) : null)
  } else if (drag.kind === 'cord') {
    drag.b = p
    const dx = drag.b[0] - drag.a[0]
    const dy = drag.b[1] - drag.a[1]
    showGuide(Math.hypot(dx, dy) > 0.04 ? chord(yard.poly, drag.a, snapDir(dx, dy)) : null)
  } else if (drag.kind === 'stitch') {
    if (inside(yard.poly, p)) drag.b = snap(p)
    showGuide(Math.hypot(drag.b[0] - drag.a[0], drag.b[1] - drag.a[1]) > 0.03 ? [drag.a, drag.b] : null)
  } else if (inside(yard.poly, p)) {
    const q = snap(p)
    if (q[0] !== drag.last[0] || q[1] !== drag.last[1]) {
      drag.last = q
      drag.tie.pts.push(topFace(yard.folds, q))
      if (drag.tie.pts.length % 3 === 0) sound.brush()
      showTies()
    }
  }
})

// A ring under the pointer shows where a resist will go, or which one a click removes.
function hover(p) {
  const on = p && idle() && inside(yard.poly, p)
  if (yard.tool === 'fold' || !on) {
    ghost.visible = false
    canvas.style.cursor = on ? 'grab' : ''
    return
  }
  canvas.style.cursor = 'pointer'
  const old = tieAt(p, yard.tool === 'knot' || yard.tool === 'bigknot' ? 'knot' : null)
  const mine = old >= 0 ? yard.ties[old] : null
  ghost.visible = !mine || mine.type === 'knot'
  if (!ghost.visible) return
  const q = mine ? mine.q : snap(p)
  const r = mine ? mine.r : yard.tool === 'paste' ? 0.025 : yard.tool === 'knot' || yard.tool === 'bigknot' ? knotSize() : 0.012
  ghost.position.copy(world(q, stackHeight() + (mine ? 0.09 : 0.012)))
  ghost.scale.setScalar(r * CL)
  ghost.material.color.set(mine ? 0xff9d6e : 0xfff1c9)
}

function untie(tie) {
  const i = yard.ties.indexOf(tie)
  if (i < 0) return
  yard.ties.splice(i, 1)
  sound.untie()
  showTies()
  refresh()
}

function showGuide(seg) {
  guide.visible = !!seg
  if (!seg) return
  const y = stackHeight() + 0.02
  guide.geometry.setFromPoints([world(seg[0], y), world(seg[1], y)])
  guide.computeLineDistances()
}

async function endDrag() {
  const d = drag
  drag = null
  showGuide(null)
  if (!d || d.kind === 'paste') return
  if (d.kind === 'cord') {
    const dx = d.b[0] - d.a[0]
    const dy = d.b[1] - d.a[1]
    const seg = Math.hypot(dx, dy) > 0.04 ? chord(yard.poly, d.a, snapDir(dx, dy)) : null
    if (seg) {
      yard.ties.push({ type: 'cord', a: seg[0], b: seg[1], w: 0.018 })
      sound.tie()
      showTies()
      refresh()
    } else if (d.under) untie(d.under)
    return
  }
  if (d.kind === 'stitch') {
    if (Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) > 0.03) {
      yard.ties.push({ type: 'stitch', a: d.a, b: d.b })
      sound.stitch()
      showTies()
      refresh()
    } else if (d.under) untie(d.under)
    return
  }
  const a = yard.active
  if (!a) return
  yard.busy = true
  const from = a.theta
  const land = from > Math.PI * 0.42
  const to = land ? Math.PI : 0
  await tween(140 + 260 * (Math.abs(to - from) / Math.PI), (t) => {
    a.theta = from + (to - from) * t
    dirty = true
  })
  yard.active = null
  if (land) {
    yard.folds.push({ c: a.c, n: a.n })
    yard.poly = clip(yard.poly, a)
    sound.fold()
    showTies()
  }
  dirty = true
  yard.busy = false
  refresh()
}
canvas.addEventListener('pointerup', endDrag)
canvas.addEventListener('pointercancel', endDrag)

// ---------- actions ----------

const tweens = []
const smooth = (t) => t * t * (3 - 2 * t)
function tween(ms, fn, ease = smooth) {
  return new Promise((done) => tweens.push({ t0: performance.now(), ms, fn, ease, done }))
}

function polyFromFolds() {
  let p = SQUARE
  for (const f of yard.folds) p = clip(p, f)
  return p
}

async function openFold() {
  if (!idle() || !yard.folds.length || yard.dips.length || yard.ties.some((t) => t.type !== 'paste')) return
  yard.busy = true
  const f = yard.folds.pop()
  yard.active = { c: f.c, n: f.n, theta: Math.PI }
  showTies()
  sound.unfold()
  await tween(420, (t) => {
    yard.active.theta = Math.PI * (1 - t)
    dirty = true
  })
  yard.active = null
  yard.poly = polyFromFolds()
  showTies()
  dirty = true
  yard.busy = false
  refresh()
}

function undo() {
  if (!idle()) return
  if (yard.ties.length) {
    yard.ties.pop()
    sound.untie()
    showTies()
    refresh()
  } else openFold()
}

let wet = 0

// Drops that fall from the cloth on its way back from the vat.
const DROPS = 48
const drops = Array.from({ length: DROPS }, () => ({ life: 0, x: 0, y: 0, z: 0, v: 0 }))
const dropGeo = new THREE.BufferGeometry()
dropGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 3), 3))
const dropCloud = new THREE.Points(dropGeo, new THREE.PointsMaterial({ color: 0x24378f, size: 0.045, transparent: true, opacity: 0.9 }))
dropCloud.frustumCulled = false
scene.add(dropCloud)
let dripping = false

function drip(dt) {
  const pos = dropGeo.attributes.position.array
  let spare = dripping ? 2 : 0
  for (let i = 0; i < DROPS; i++) {
    const d = drops[i]
    if (d.life <= 0 && spare > 0) {
      spare--
      const xs = yard.poly.map((q) => q[0])
      const ys = yard.poly.map((q) => q[1])
      const q = [Math.min(...xs) + Math.random() * (Math.max(...xs) - Math.min(...xs)), Math.min(...ys) + Math.random() * (Math.max(...ys) - Math.min(...ys))]
      if (!inside(yard.poly, q)) continue
      const w = world(q).add(clothGroup.position)
      Object.assign(d, { life: 1, x: w.x, y: w.y, z: w.z, v: 0 })
    }
    if (d.life > 0) {
      d.v += 9 * dt
      d.y -= d.v * dt
      if (d.y < 0) d.life = 0
    }
    pos[i * 3] = d.x
    pos[i * 3 + 1] = d.life > 0 ? d.y : -5
    pos[i * 3 + 2] = d.z
  }
  dropGeo.attributes.position.needsUpdate = true
}

function splash() {
  sound.splash()
  const t0 = performance.now()
  ripples.forEach((m, i) =>
    tweens.push({
      t0: t0 + i * 170,
      ms: 1100,
      ease: (t) => t,
      fn: (t) => {
        m.scale.setScalar(0.25 + t * 1.05)
        m.material.opacity = t <= 0 ? 0 : 0.5 * (1 - t)
      },
      done: () => {},
    }),
  )
}

async function dip() {
  if (!idle() || yard.dips.length >= MAX_DIPS) return
  yard.busy = true
  ghost.visible = false
  refresh()
  const c = centroid(yard.poly)
  const tx = POT.x - (c[0] - 0.5) * CL
  const tz = POT.z - (c[1] - 0.5) * CL
  const g = clothGroup.position
  const ties = yard.ties.slice()
  const dyed = startDye([...yard.dips, ties])
  await tween(260, (t) => (g.y = LIFT * t))
  await tween(420, (t) => g.set(tx * t, LIFT, tz * t))
  await tween(300, (t) => (g.y = LIFT - (LIFT - SUNK) * t), (t) => t * t)
  splash()
  const levels = await dyed
  yard.dips.push(ties)
  paintCloth(freshCanvas.getContext('2d'), levels, TEX, true)
  airing = -0.25 // it stays green while it is still under
  dyeCtx.drawImage(freshCanvas, 0, 0)
  dyeTex.needsUpdate = true
  requestAnimationFrame(() => paintCloth(dryCanvas.getContext('2d'), levels, TEX))
  showTies()
  wet = 1
  await tween(240, () => {})
  dripping = true
  await tween(340, (t) => (g.y = SUNK + (LIFT - SUNK) * t))
  await tween(420, (t) => g.set(tx * (1 - t), LIFT, tz * (1 - t)))
  await tween(260, (t) => (g.y = LIFT * (1 - t)))
  g.set(0, 0, 0)
  dripping = false
  yard.busy = false
  refresh()
}

const wantedCache = new Map()
function wanted(order, size) {
  const key = (order.daily || order.name) + size
  if (!wantedCache.has(key)) wantedCache.set(key, dyeLevels(order.folds, order.dips, size))
  return wantedCache.get(key)
}

// One plain line on what to change next time.
function whatWentWrong(v, dipped) {
  if (!dipped) return 'It never went in the vat.'
  if (v.pale) return 'Too pale. It wanted more dips.'
  if (v.right < 0.8 && v.found < 0.8) return 'The marks are in the wrong places. Look again at the folds.'
  if (v.found < 0.9) return 'Some of the marks are missing.'
  if (v.right < 0.9) return 'There are marks nobody asked for.'
  if (v.tone < 0.85) {
    const white = v.whites[0] - v.whites[1]
    if (Math.abs(v.blues[0] - v.blues[1]) > Math.abs(white) * 0.6) return 'Right places, wrong shades. What comes off between dips turns pale.'
    return white < 0 ? 'Right places, but the marks are too small.' : 'Right places, but the marks are too big.'
  }
  return 'The marks are a little out of place.'
}

async function reveal() {
  if (!idle() || (!yard.folds.length && !yard.dips.length)) return
  yard.busy = true
  ghost.visible = false
  refresh()
  const order = yard.order
  const dipped = yard.dips.length
  const made = dyeLevels(yard.folds, yard.dips, 64)
  dyeCtx.drawImage(dryCanvas, 0, 0)
  dyeTex.needsUpdate = true
  airing = 1
  lean(1)
  await tween(260, (t) => tieGroup.scale.setScalar(1 - t))
  yard.ties = []
  showTies()
  tieGroup.scale.setScalar(1)
  while (yard.folds.length) {
    const f = yard.folds.pop()
    yard.active = { c: f.c, n: f.n, theta: Math.PI }
    sound.unfold()
    await tween(520, (t) => {
      yard.active.theta = Math.PI * (1 - t)
      dirty = true
    })
    yard.active = null
  }
  yard.poly = SQUARE
  dirty = true
  yard.revealed = true
  yard.busy = false
  const box = $('result')
  box.style.display = 'block'
  if (!order) {
    box.innerHTML = '<span class="pct">On the line</span><small>Your own cloth, drying with the rest.</small>'
    $('save').style.display = 'block'
    hangOut()
    save.own = true
    feats()
    sound.verdict(2)
  } else {
    const verdict = judge(made, wanted(order, 64))
    const pct = dipped ? Math.round(verdict.score * 100) : 0
    const stars = starsFor(pct)
    const before = earned()
    if (pct > bestOf(order)) {
      if (order.daily) save.daily[order.daily] = pct
      else save.best[order.name] = pct
      keep()
    }
    const gain = earned() - before
    if (gain) platform.postEarned(earned())
    const line = ['Not what was asked for. Nothing paid.', 'Near enough. Paid less than half.', 'Close. Most of the price.', 'Just what was asked for. Full price.'][stars]
    box.innerHTML = `<span class="pct">${pct}%</span><span class="stars">${starText(stars)}</span><small>${line}${gain ? ` +${naira(gain)}` : ''}</small>`
    const why = stars < 3 ? whatWentWrong(verdict, dipped) : ''
    if (why) {
      const tip = document.createElement('small')
      tip.className = 'why'
      tip.textContent = why
      box.append(tip)
    }
    if (stars) hangOut()
    feats()
    sound.verdict(stars)
  }
  showOrder(false)
  refresh()
}

function fresh() {
  if (yard.busy) return
  lean(0)
  Object.assign(yard, { folds: [], poly: SQUARE, active: null, ties: [], dips: [], revealed: false })
  $('result').style.display = 'none'
  $('save').style.display = 'none'
  wet = 0
  repaint()
  showTies()
  dirty = true
  yard.tool = 'fold'
  refresh()
}

// ---------- the card, the purse and the day book ----------

let creasesOn = false

function drawCreases() {
  const c = $('lines')
  const g = c.getContext('2d')
  const n = c.width
  g.clearRect(0, 0, n, n)
  if (!creasesOn || !yard.order) return
  const img = g.createImageData(n, n)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = creaseAt(yard.order.folds, (i + 0.5) / n, (j + 0.5) / n, 0.006)
      if (k < 0 || (i + j) % 6 > 3) continue
      const o = (j * n + i) * 4
      img.data[o] = 255
      img.data[o + 1] = 214 - k * 26
      img.data[o + 2] = 140 - k * 30
      img.data[o + 3] = 255
    }
  }
  g.putImageData(img, 0, 0)
}

function showOrder(redraw = true) {
  const o = yard.order
  for (const b of document.querySelectorAll('[data-mode]')) b.classList.toggle('on', b.dataset.mode === yard.mode)
  $('want').style.display = o ? '' : 'none'
  $('creases').style.display = o ? '' : 'none'
  if (!o) {
    $('count').textContent = 'Your own cloth'
    $('name').textContent = 'Free dyeing'
    $('who').textContent = 'No order to fill'
    $('note').textContent = 'Every tool is out. Make what you like, and it goes on the line.'
    $('price').textContent = ''
  } else {
    $('count').textContent = o.daily ? 'Cloth of the day' : o.walkIn ? `Walk-in ${o.walkIn}` : `Order ${yard.index + 1} of ${ORDERS.length}`
    $('name').textContent = o.daily || o.walkIn ? 'Match this cloth' : o.name
    $('who').textContent = o.customer
    $('note').textContent = o.note
    const best = bestOf(o)
    $('price').innerHTML = best ? `Best <b>${best}%</b> ${starText(starsFor(best))}` : `Pays <b>${naira(o.price)}</b>`
    if (redraw) {
      paintCloth($('target').getContext('2d'), wanted(o, 194), 194)
      drawCreases()
    }
  }
  $('creases').textContent = creasesOn ? 'Hide folds' : 'Show folds'
  $('earned').textContent = naira(earned())
}

function setOrder(i) {
  yard.mode = 'orders'
  yard.index = i
  yard.order = orderAt(i)
  showOrder()
  fresh()
}

function setMode(mode) {
  if (yard.busy) return
  if (mode === 'orders') return setOrder(yard.index)
  yard.mode = mode
  yard.order = mode === 'daily' ? dailyOrder() : null
  showOrder()
  fresh()
}

function openBook(open) {
  $('book').classList.toggle('open', open)
  if (!open) return
  const pages = $('pages')
  pages.textContent = ''
  ORDERS.forEach((o, i) => {
    const b = document.createElement('button')
    const free = unlocked(i)
    b.className = 'page' + (free ? '' : ' locked') + (yard.mode === 'orders' && i === yard.index ? ' here' : '')
    b.disabled = !free
    const c = document.createElement('canvas')
    c.width = c.height = 112
    paintCloth(c.getContext('2d'), wanted(o, 112), 112)
    const name = document.createElement('span')
    name.textContent = free ? o.name : 'Not yet'
    const stars = document.createElement('i')
    stars.textContent = free ? starText(starsFor(bestOf(o))) : naira(o.price)
    b.append(c, name, stars)
    b.addEventListener('click', () => {
      sound.click()
      openBook(false)
      setOrder(i)
    })
    pages.append(b)
  })
  // once the book is filled, passers-by keep coming
  if (unlocked(ORDERS.length)) {
    let i = ORDERS.length
    while (bestOf(orderAt(i)) >= 60) i++
    const o = orderAt(i)
    const b = document.createElement('button')
    b.className = 'page' + (yard.mode === 'orders' && yard.index >= ORDERS.length ? ' here' : '')
    const c = document.createElement('canvas')
    c.width = c.height = 112
    paintCloth(c.getContext('2d'), wanted(o, 112), 112)
    const name = document.createElement('span')
    name.textContent = 'Walk-ins'
    const done = document.createElement('i')
    done.textContent = `${i - ORDERS.length} served`
    b.append(c, name, done)
    b.addEventListener('click', () => {
      sound.click()
      openBook(false)
      setOrder(i)
    })
    pages.append(b)
  }
  const marks = $('feats')
  marks.textContent = ''
  for (const f of FEATS) {
    const chip = document.createElement('span')
    chip.className = 'feat' + (save.feats && save.feats[f.id] ? ' got' : '')
    chip.textContent = f.title
    chip.title = f.description
    marks.append(chip)
  }
  const list = $('takings')
  list.textContent = ''
  platform.takings().then((rows) => {
    if (!rows || !rows.length || !$('book').classList.contains('open')) return
    const head = document.createElement('div')
    head.className = 'eyebrow'
    head.textContent = 'Best takings'
    list.append(head)
    for (const r of rows) {
      const row = document.createElement('div')
      row.className = 'taking' + (r.mine ? ' mine' : '')
      const who = document.createElement('span')
      who.textContent = `${r.rank}. ${r.name}`
      const sum = document.createElement('b')
      sum.textContent = naira(r.score)
      row.append(who, sum)
      list.append(row)
    }
  })
}

let hintTimer = 0
function refuse(text) {
  sound.nope()
  $('hint').textContent = text
  clearTimeout(hintTimer)
  hintTimer = setTimeout(refresh, 2600)
}

const TOOL_HINT = {
  knot: 'Click the cloth to tie a pebble into it. Click a knot to untie it.',
  bigknot: 'Click the cloth to tie a big knot. Click a knot to untie it.',
  cord: 'Drag along the cloth to bind a cord right across it. Click a cord to take it off.',
  stitch: 'Drag from point to point to sew a line. Click a line to pull it out.',
  paste: 'Drag to brush starch paste on the face you can see. Undo takes a stroke off.',
}

function refresh() {
  const { folds, ties, dips, busy, revealed, order } = yard
  const allowed = order ? order.tools : TOOLS.length
  for (const b of document.querySelectorAll('[data-tool]')) {
    const k = TOOLS.indexOf(b.dataset.tool)
    b.style.display = k < allowed ? '' : 'none'
    b.classList.toggle('on', b.dataset.tool === yard.tool)
    b.disabled = revealed
  }
  const tied = ties.some((t) => t.type !== 'paste')
  $('undo').disabled = busy || revealed || (!ties.length && (!folds.length || dips.length > 0))
  $('dip').disabled = busy || revealed || dips.length >= MAX_DIPS
  $('dip').firstChild.textContent = dips.length ? `Dip again (${dips.length})` : 'Dip'
  $('reveal').disabled = busy || revealed || (!folds.length && !dips.length)
  $('again').disabled = busy
  const more = yard.mode === 'orders' && unlocked(yard.index + 1)
  $('next').style.display = revealed && more ? '' : 'none'
  const glow = teach()
  if (busy) return
  clearTimeout(hintTimer)
  const hint = $('hint')
  if (glow === 'undo') hint.textContent = 'This order needs two straight folds. Undo and fold side to side.'
  else if (glow === 'bigknot') hint.textContent = 'Now pick Big knot.'
  else if (lesson?.at) hint.textContent = 'Click inside the ring to tie the knot.'
  else if (revealed) hint.textContent = order ? 'Your cloth. Try again with a new cloth, or take the next order.' : 'Your cloth. Start another whenever you like.'
  else if (dips.length >= FULL_DIPS) hint.textContent = 'Deep indigo. Unfold it and see what you made.'
  else if (dips.length) hint.textContent = `Dip ${dips.length} of ${FULL_DIPS}. More dips, deeper blue. Whatever you untie now comes out pale.`
  else if (yard.tool !== 'fold') hint.textContent = TOOL_HINT[yard.tool]
  else if (tied) hint.textContent = 'Dip it in the indigo. Whatever is tied stays white.'
  else if (folds.length) hint.textContent = 'Fold again, or pick a knot and tie the cloth.'
  else hint.textContent = 'Drag one side of the cloth across to fold it.'
}

function pickTool(tool) {
  const allowed = yard.order ? yard.order.tools : TOOLS.length
  if (yard.revealed || TOOLS.indexOf(tool) >= allowed) return
  yard.tool = tool
  sound.click()
  refresh()
}

for (const b of document.querySelectorAll('[data-tool]')) b.addEventListener('click', () => pickTool(b.dataset.tool))
for (const b of document.querySelectorAll('[data-mode]')) {
  b.addEventListener('click', () => {
    sound.click()
    setMode(b.dataset.mode)
  })
}
$('undo').addEventListener('click', undo)
$('dip').addEventListener('click', dip)
$('reveal').addEventListener('click', reveal)
$('again').addEventListener('click', fresh)
$('next').addEventListener('click', () => setOrder(yard.index + 1))
$('open-book').addEventListener('click', () => openBook(true))
$('close-book').addEventListener('click', () => openBook(false))

function openHelp(open) {
  $('help').classList.toggle('open', open)
  $('wipe').style.display = ''
  $('wipe-sure').style.display = 'none'
}
$('open-help').addEventListener('click', () => openHelp(true))
$('close-help').addEventListener('click', () => openHelp(false))
$('wipe').addEventListener('click', () => {
  $('wipe').style.display = 'none'
  $('wipe-sure').style.display = 'flex'
})
$('wipe-no').addEventListener('click', () => openHelp(true))
$('wipe-yes').addEventListener('click', () => {
  try {
    localStorage.removeItem(KEY)
  } catch {}
  location.reload()
})
$('book').addEventListener('click', (ev) => ev.target === $('book') && openBook(false))
$('creases').addEventListener('click', () => {
  creasesOn = !creasesOn
  drawCreases()
  showOrder(false)
})
// The page the game sits in may not let it hand over a file, so the picture
// goes on the clipboard first, and comes as a file only where that fails.
$('save').addEventListener('click', async () => {
  const button = $('save')
  const blob = await new Promise((done) => dryCanvas.toBlob(done))
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    button.textContent = 'Copied. Paste it anywhere.'
  } catch {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'indigo-yard-cloth.png'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    button.textContent = 'Saved as a picture'
  }
  setTimeout(() => (button.textContent = 'Copy picture'), 2600)
})

let hostMuted = false
let paused = false
// quiet when the player, the page or a hidden tab says so
const hush = () => sound.setMuted(save.muted || hostMuted || paused || document.hidden)
document.addEventListener('visibilitychange', hush)
function setMute(on) {
  save.muted = on
  keep()
  hush()
  $('mute').textContent = on ? 'Sound off' : 'Sound on'
}
$('mute').addEventListener('click', () => setMute(!save.muted))

let viewT = 0 // 0 at the gate, 1 at the mat
$('begin').addEventListener('click', () => {
  yard.started = true
  document.body.classList.remove('titled')
  $('title').classList.add('gone')
  hush()
  sound.air()
  sound.verdict(3)
  tween(1500, (t) => {
    viewT = t
    place()
  })
  refresh()
})

window.addEventListener('keydown', (ev) => {
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return
  const k = ev.key.toLowerCase()
  if (!yard.started) {
    if (k === 'enter' || k === ' ') $('begin').click()
    return
  }
  if ($('book').classList.contains('open')) {
    if (k === 'escape' || k === 'b') openBook(false)
    return
  }
  if ($('help').classList.contains('open')) {
    if (k === 'escape' || k === 'h' || k === '?') openHelp(false)
    return
  }
  if (k >= '1' && k <= '6') pickTool(TOOLS[k - 1])
  else if (k === 'd') dip()
  else if (k === 'u' || k === 'enter') reveal()
  else if (k === 'z') undo()
  else if (k === 'n') fresh()
  else if (k === 'b') openBook(true)
  else if (k === 'h' || k === '?') openHelp(true)
  else if (k === 'm') setMute(!save.muted)
  else if (k === 'arrowright' && $('next').style.display !== 'none') setOrder(yard.index + 1)
})

// ---------- a hand to follow on the first order ----------

const arrow = new THREE.Group()
{
  const shape = new THREE.Shape()
  shape.moveTo(0, -0.035)
  shape.lineTo(0.42, -0.035)
  shape.lineTo(0.42, -0.1)
  shape.lineTo(0.62, 0)
  shape.lineTo(0.42, 0.1)
  shape.lineTo(0.42, 0.035)
  shape.lineTo(0, 0.035)
  const flat = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({ color: 0xfff1c9, transparent: true, depthTest: false, side: THREE.DoubleSide }),
  )
  flat.rotation.x = -Math.PI / 2
  flat.renderOrder = 7
  arrow.add(flat)
  arrow.visible = false
  scene.add(arrow)
}
const coachRing = ghost.clone()
coachRing.material = ghost.material.clone()
scene.add(coachRing)
let lesson = null // what to show: { from, to } for a fold, { at, r } for a knot

const coaching = () => yard.started && yard.mode === 'orders' && yard.index === 0 && !bestOf(ORDERS[0]) && !yard.revealed

// Work out the next step of "Four moons" from where the player has got to.
function teach() {
  lesson = null
  let glow = null
  if (coaching() && !yard.busy) {
    const c = centroid(yard.poly)
    const { folds, ties, dips } = yard
    const straight = folds.every((f) => Math.abs(f.n[0]) < 0.01 || Math.abs(f.n[1]) < 0.01)
    if (dips.length >= FULL_DIPS) glow = 'reveal'
    else if (ties.length) glow = 'dip'
    else if (folds.length === 0) lesson = { from: [0.88, 0.5], to: [0.3, 0.5] }
    else if (folds.length === 1 && straight) {
      const sideways = Math.abs(folds[0].n[0]) > 0.5
      lesson = sideways ? { from: [c[0], 0.88], to: [c[0], 0.3] } : { from: [0.88, c[1]], to: [0.3, c[1]] }
    } else if (folds.length === 2 && straight) {
      if (yard.tool === 'bigknot') lesson = { at: c, r: 0.085 }
      else glow = 'bigknot'
    } else glow = 'undo'
  }
  for (const b of document.querySelectorAll('#bar button')) b.classList.toggle('pulse', (b.id || b.dataset.tool) === glow)
  return glow
}

function coach(now) {
  const beat = (now % 1500) / 1500
  arrow.visible = !!lesson?.from && !drag
  coachRing.visible = !!lesson?.at && !drag
  if (arrow.visible) {
    const a = world(lesson.from, stackHeight() + 0.03)
    const b = world(lesson.to, stackHeight() + 0.03)
    arrow.position.copy(a).lerp(b, smooth(beat) * 0.55)
    arrow.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x)
    arrow.children[0].material.opacity = Math.sin(Math.PI * beat) * 0.95
  }
  if (coachRing.visible) {
    coachRing.position.copy(world(lesson.at, stackHeight() + 0.014))
    coachRing.scale.setScalar(lesson.r * CL * (1 + 0.12 * Math.sin(beat * Math.PI * 2)))
  }
}

// ---------- camera ----------

// Everything the player works with: the mat and the vat.
const WORK = []
for (const x of [-1.08, 1.08]) for (const z of [-1.08, 1.08]) WORK.push(new THREE.Vector3(x, 0, z))
for (let a = 0; a < 8; a++) {
  const x = POT.x + Math.cos((a * Math.PI) / 4) * 1.48 * POT_SCALE
  const z = POT.z + Math.sin((a * Math.PI) / 4) * 1.48 * POT_SCALE
  WORK.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 0.95 * POT_SCALE, z))
}

let workDist = 8

function aim(dist, pitch, look = LOOK) {
  camera.position.set(look.x, look.y + dist * Math.sin(pitch), look.z + dist * Math.cos(pitch))
  camera.lookAt(look)
  camera.updateMatrixWorld()
}

// Lean in over the mat for the unfolding, and sit back afterwards.
const MAT_LOOK = new THREE.Vector3(0.12, 0, -0.12)
const eye = new THREE.Vector3()
let leanT = 0
function lean(to) {
  const from = leanT
  if (from === to) return
  tween(900, (t) => {
    leanT = from + (to - from) * t
    place()
  })
}

// From the gate, a wider and lower look at the yard; at the mat, the working view.
function place() {
  const k = smooth(viewT)
  const f = smooth(leanT)
  aim(workDist * (1.32 - 0.32 * k) * (1 - 0.3 * f), PITCH - (1 - k) * 0.16 + 0.1 * f, eye.copy(LOOK).lerp(MAT_LOOK, f))
}

// The yard is drawn at the screen's own sharpness up to a budget of pixels, so
// a very large window does not cost four times a normal one, and at a lower
// sharpness still on a machine that turns out to draw it slowly.
const PIXELS = 9e6
let thrift = 1
const pace = { frames: 0, ms: 0, slow: 0 }
function sharpness(w, h) {
  const most = Math.min(window.devicePixelRatio, 2, Math.sqrt(PIXELS / (w * h)))
  return Math.max(Math.min(0.75, most), most * thrift)
}
function watchPace(ms) {
  if (dyeJob || ms > 250) return // the vat's sums or a sleeping tab, not the drawing
  pace.frames++
  pace.ms += ms
  if (pace.frames < 90) return
  pace.slow = pace.ms / pace.frames > 24 ? pace.slow + 1 : 0
  pace.frames = pace.ms = 0
  if (pace.slow < 2 || thrift < 0.45) return
  pace.slow = 0
  thrift *= 0.8
  renderer.setPixelRatio(sharpness(window.innerWidth, window.innerHeight))
}

function fit() {
  const w = window.innerWidth
  const h = window.innerHeight
  renderer.setPixelRatio(sharpness(w, h))
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  // pull the camera back until the mat and the vat sit clear of the interface
  const card = $('card').getBoundingClientRect()
  const floor = -1 + (2 * 150) / h
  const v = new THREE.Vector3()
  for (workDist = 5; workDist < 30; workDist += 0.15) {
    aim(workDist, PITCH)
    const clear = WORK.every((p) => {
      v.copy(p).project(camera)
      const px = ((v.x + 1) / 2) * w
      const py = ((1 - v.y) / 2) * h
      const underCard = px < card.right + 24 && py < card.bottom + 24
      return Math.abs(v.x) < 0.95 && v.y > floor && v.y < 0.9 && !underCard
    })
    if (clear) break
  }
  place()
}
window.addEventListener('resize', fit)

let last = performance.now()
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000)
  const ms = now - last
  last = now
  if (paused) return requestAnimationFrame(frame)
  watchPace(ms)
  for (let i = tweens.length - 1; i >= 0; i--) {
    const w = tweens[i]
    const t = Math.min(1, Math.max(0, (now - w.t0) / w.ms))
    w.fn(w.ease(t))
    if (t === 1) {
      tweens.splice(i, 1)
      w.done()
    }
  }
  if (wet > 0) wet = Math.max(0, wet - dt * 0.22)
  work()
  air(dt)
  drip(dt)
  coach(now)
  clothMat.color.setScalar(1 - 0.24 * wet)
  clothMat.roughness = 0.93 - 0.45 * wet
  yardScene.update(now)
  if (dirty) layout()
  renderer.render(scene, camera)
  requestAnimationFrame(frame)
}

// cloths already on the line when the day starts
{
  const c = document.createElement('canvas')
  c.width = c.height = 256
  ;[
    [4, ORDERS[1]],
    [5, ORDERS[8]],
    [6, ORDERS[2]],
  ].forEach(([slot, o]) => {
    paintCloth(c.getContext('2d'), dyeLevels(o.folds, o.dips, 256), 256)
    yardScene.hang(c, slot)
  })
  // then the player's own, where they were left
  for (const kept of Array.isArray(save.line) ? save.line : []) {
    if (!(kept.slot >= 0 && kept.slot < yardScene.slots) || typeof kept.picture !== 'string' || !kept.picture.startsWith('data:image/')) continue
    const img = new Image()
    img.onload = () => yardScene.hang(img, kept.slot)
    img.src = kept.picture
  }
}

$('mute').textContent = save.muted ? 'Sound off' : 'Sound on'
// start at the first order that is not yet filled
let start = 0
while (bestOf(orderAt(start)) >= 60) start++
setOrder(start)
fit()
requestAnimationFrame(frame)

platform.start({
  onPause: (on) => {
    paused = on
    hush()
  },
  onMute: (on) => {
    hostMuted = on
    hush()
  },
}).then(() => feats(true)) // anything earned before the page was reached goes up now

if (import.meta.env.DEV) {
  // where a point of the packet is on screen, for driving the game from tests
  const screenOf = (u, v) => {
    const r = canvas.getBoundingClientRect()
    const w = world([u, v], stackHeight()).project(camera)
    return [Math.round(r.left + ((w.x + 1) / 2) * r.width), Math.round(r.top + ((1 - w.y) / 2) * r.height)]
  }
  Object.assign(window, { yard, dyeCanvas, screenOf, setOrder, setMode, sound, watchPace })
}
