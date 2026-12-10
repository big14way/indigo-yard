import * as THREE from 'three'
import { SQUARE, centroid, clip, foldPoint, inside, neatFolds, side } from './fold.js'
import { FULL_DIPS, dyeLevels, match, paintCloth } from './dye.js'

const CL = 1.6 // cloth edge, world units
const SEG = 96 // cloth mesh squares per side
const TH = 0.0055 // height of one layer of cotton
const TEX = 512 // dye texture size
const MAX_DIPS = 6
const POT = new THREE.Vector3(2.55, 0, -0.05)
const LIQUID_Y = 0.78

const H = { c: [0.5, 0.5], n: [1, 0] }
const V = { c: [0.5, 0.5], n: [0, 1] }
const DIAG = { c: [0.25, 0.25], n: [Math.SQRT1_2, -Math.SQRT1_2] }
const moon = { type: 'knot', q: [0.25, 0.25], r: 0.085 }
const road = { type: 'cord', a: [0.125, 0], b: [0.125, 1], w: 0.02 }
const stud = { type: 'knot', q: [0.03125, 0.25], r: 0.05 }
const stud2 = { type: 'knot', q: [0.03125, 0.75], r: 0.05 }
const petal = { type: 'knot', q: [0.125, 0.3125], r: 0.05 }
const seed = { type: 'knot', q: [0.3125, 0.4375], r: 0.05 }

const ORDERS = [
  {
    name: 'Four moons',
    note: 'Fold the cloth in half twice. Tie one big knot. Dip four times.',
    folds: [H, V],
    dips: [[moon], [moon], [moon], [moon]],
  },
  {
    name: 'Road and stones',
    note: 'A cord tied along a folded strip makes a stripe on every layer.',
    folds: [H, { c: [0.25, 0.5], n: [1, 0] }],
    dips: [[road, stud, stud2], [road, stud, stud2], [road], [road]],
  },
  {
    name: 'Eight seeds',
    note: 'A knot untied between dips comes out pale blue, not white.',
    folds: [H, V, DIAG],
    dips: [[petal, seed], [petal, seed], [petal], [petal]],
  },
]

const yard = {
  order: 0,
  folds: [],
  poly: SQUARE,
  active: null, // the fold being made: { c, n, theta }
  ties: [],
  dips: [], // one list of ties per dip
  tool: 'fold',
  busy: false,
  revealed: false,
}

// ---------- scene ----------

const canvas = document.getElementById('yard')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.08

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x2a1c12)
scene.fog = new THREE.Fog(0x2a1c12, 7, 19)
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60)
const LOOK = new THREE.Vector3(1.22, 0, 0.12)

function drawn(size, draw, repeat = 1) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  draw(c.getContext('2d'), size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 8
  return t
}

const earth = drawn(
  512,
  (g, s) => {
    g.fillStyle = '#7a5840'
    g.fillRect(0, 0, s, s)
    for (let i = 0; i < 5200; i++) {
      const v = Math.random()
      g.fillStyle = v < 0.5 ? `rgba(60,34,18,${0.05 + Math.random() * 0.1})` : `rgba(214,160,104,${0.04 + Math.random() * 0.08})`
      const r = 1 + Math.random() * (v < 0.04 ? 9 : 3)
      g.beginPath()
      g.arc(Math.random() * s, Math.random() * s, r, 0, 7)
      g.fill()
    }
  },
  7,
)
const groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), new THREE.MeshStandardMaterial({ map: earth, roughness: 1 }))
groundMesh.rotation.x = -Math.PI / 2
groundMesh.position.y = -0.06
groundMesh.receiveShadow = true
scene.add(groundMesh)

const weave = drawn(
  256,
  (g, s) => {
    g.fillStyle = '#c29a5c'
    g.fillRect(0, 0, s, s)
    const step = s / 16
    for (let j = 0; j < 16; j++) {
      for (let i = 0; i < 16; i++) {
        const over = (i + j) % 2 === 0
        g.fillStyle = over ? `rgba(240,208,150,${0.28 + Math.random() * 0.2})` : `rgba(92,60,24,${0.22 + Math.random() * 0.18})`
        g.fillRect(i * step + 1, j * step + 1, step - 2, step - 2)
      }
    }
  },
  5,
)
const mat = new THREE.Mesh(new THREE.BoxGeometry(CL + 0.5, 0.05, CL + 0.5), new THREE.MeshStandardMaterial({ map: weave, roughness: 0.95 }))
mat.position.y = -0.032
mat.receiveShadow = true
mat.castShadow = true
scene.add(mat)

// the dye pot
const pot = new THREE.Group()
pot.position.copy(POT)
const profile = [
  [0.9, 0],
  [1.26, 0.1],
  [1.45, 0.4],
  [1.43, 0.64],
  [1.31, 0.82],
  [1.38, 0.9],
  [1.33, 0.93],
].map(([r, y]) => new THREE.Vector2(r, y))
const clay = new THREE.Mesh(
  new THREE.LatheGeometry(profile, 72),
  new THREE.MeshStandardMaterial({ color: 0x8e4a2a, roughness: 0.88, side: THREE.DoubleSide }),
)
clay.castShadow = true
clay.receiveShadow = true
pot.add(clay)
const liquid = new THREE.Mesh(
  new THREE.CircleGeometry(1.34, 72),
  new THREE.MeshStandardMaterial({ color: 0x1a2a78, roughness: 0.2, metalness: 0 }),
)
liquid.rotation.x = -Math.PI / 2
liquid.position.y = LIQUID_Y
pot.add(liquid)
// the "flower": the coppery-blue foam that sits on a live indigo vat
const flower = drawn(512, (g, s) => {
  g.clearRect(0, 0, s, s)
  for (let i = 0; i < 900; i++) {
    const a = Math.random() * Math.PI * 2
    const d = (0.55 + 0.45 * Math.sqrt(Math.random())) * (s / 2 - 6) * (Math.random() < 0.18 ? Math.random() : 1)
    const x = s / 2 + Math.cos(a) * d
    const y = s / 2 + Math.sin(a) * d
    const r = 1.5 + Math.random() * 5
    g.strokeStyle = Math.random() < 0.3 ? 'rgba(196,140,110,0.5)' : 'rgba(128,156,236,0.55)'
    g.fillStyle = 'rgba(70,96,190,0.25)'
    g.lineWidth = 1
    g.beginPath()
    g.arc(x, y, r, 0, 7)
    g.fill()
    g.stroke()
  }
})
const froth = new THREE.Mesh(
  new THREE.CircleGeometry(1.34, 72),
  new THREE.MeshBasicMaterial({ map: flower, transparent: true, opacity: 0.9, depthWrite: false }),
)
froth.rotation.x = -Math.PI / 2
froth.position.y = LIQUID_Y + 0.004
pot.add(froth)
const ripples = [0, 1, 2].map(() => {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(0.96, 1, 64),
    new THREE.MeshBasicMaterial({ color: 0x6d8be0, transparent: true, opacity: 0 }),
  )
  m.rotation.x = -Math.PI / 2
  m.position.y = LIQUID_Y + 0.008
  pot.add(m)
  return m
})
scene.add(pot)

scene.add(new THREE.HemisphereLight(0xcfdcff, 0x7a4a26, 0.85))
const sun = new THREE.DirectionalLight(0xffdfb0, 2.5)
sun.position.set(-3.5, 6.5, 2.8)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.camera.left = -3
sun.shadow.camera.right = 6
sun.shadow.camera.top = 4
sun.shadow.camera.bottom = -4
sun.shadow.bias = -0.0006
sun.shadow.radius = 5
scene.add(sun)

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
  new THREE.RingGeometry(0.9, 1, 48),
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

function repaint() {
  paintCloth(dyeCtx, dyeLevels(yard.folds, yard.dips, TEX), TEX)
  dyeTex.needsUpdate = true
}

function stackHeight() {
  return 2 ** yard.folds.length * TH
}

const world = (q, y = 0) => new THREE.Vector3((q[0] - 0.5) * CL, y, (q[1] - 0.5) * CL)

const RAFFIA = new THREE.MeshStandardMaterial({ color: 0xcfa866, roughness: 0.8 })
const DYED = [0xe9e1cc, 0x7f9bc9, 0x4a6eae, 0x2c4687, 0x18285e, 0x121c49, 0x0f173d]

function showTies() {
  tieGroup.clear()
  const top = stackHeight()
  const skin = new THREE.MeshStandardMaterial({ color: DYED[Math.min(yard.dips.length, DYED.length - 1)], roughness: 0.95 })
  for (const tie of yard.ties) {
    if (tie.type === 'knot') {
      const r = tie.r * CL
      const g = new THREE.Group()
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), skin)
      bulb.scale.set(r * 0.86, r * 0.7, r * 0.86)
      bulb.position.y = r * 0.42
      bulb.castShadow = true
      const band = new THREE.Mesh(new THREE.TorusGeometry(r * 0.8, 0.013, 8, 32), RAFFIA)
      band.rotation.x = Math.PI / 2
      band.position.y = 0.014
      const band2 = new THREE.Mesh(new THREE.TorusGeometry(r * 0.83, 0.011, 8, 32), RAFFIA)
      band2.rotation.x = Math.PI / 2
      band2.position.y = 0.034
      g.add(bulb, band, band2)
      g.position.copy(world(tie.q, top))
      tieGroup.add(g)
    } else {
      const a = world(tie.a, top + 0.012)
      const b = world(tie.b, top + 0.012)
      const len = a.distanceTo(b)
      for (const off of [-0.011, 0.011]) {
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, len + 0.04, 10), RAFFIA)
        cord.position.copy(a).lerp(b, 0.5)
        cord.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
        const sideways = new THREE.Vector3(b.z - a.z, 0, a.x - b.x).normalize().multiplyScalar(off)
        cord.position.add(sideways)
        cord.castShadow = true
        tieGroup.add(cord)
      }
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

// The stretch of a line that lies on the packet.
function chord(poly, p, dir) {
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

function tieAt(p) {
  for (let i = yard.ties.length - 1; i >= 0; i--) {
    const t = yard.ties[i]
    if (t.type === 'knot') {
      if (Math.hypot(p[0] - t.q[0], p[1] - t.q[1]) < t.r) return i
    } else {
      const bx = t.b[0] - t.a[0]
      const by = t.b[1] - t.a[1]
      const k = Math.min(1, Math.max(0, ((p[0] - t.a[0]) * bx + (p[1] - t.a[1]) * by) / (bx * bx + by * by)))
      if (Math.hypot(p[0] - t.a[0] - bx * k, p[1] - t.a[1] - by * k) < 0.03) return i
    }
  }
  return -1
}

let drag = null

// Ties land on a fine grid, so the same intent gives the same cloth.
const GRID = 32
const snap = (p) => [Math.round(p[0] * GRID) / GRID, Math.round(p[1] * GRID) / GRID]
function snapDir(dx, dy) {
  const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
  return [Math.cos(a), Math.sin(a)]
}
const knotSize = () => (yard.tool === 'bigknot' ? 0.085 : 0.05)

canvas.addEventListener('pointerdown', (ev) => {
  if (yard.busy || yard.revealed || ev.button !== 0) return
  const p = clothPoint(ev)
  if (!p || !inside(yard.poly, p)) return
  canvas.setPointerCapture(ev.pointerId)
  if (yard.tool === 'fold') {
    if (yard.dips.length) return say('The cloth is wet now. Tie, dip again, or unfold it.')
    if (yard.ties.length) return say('Untie the cloth before you fold it again.')
    const options = []
    for (const f of neatFolds(yard.poly)) {
      const s = side(p, f)
      if (Math.abs(s) < 0.012) continue
      options.push({ c: f.c, n: s > 0 ? f.n : [-f.n[0], -f.n[1]], reach: Math.abs(s) })
    }
    drag = { kind: 'fold', p0: p, options }
    return
  }
  const old = tieAt(p)
  if (old >= 0) {
    yard.ties.splice(old, 1)
    showTies()
    refresh()
    return
  }
  if (yard.tool === 'cord') {
    drag = { kind: 'cord', a: snap(p), b: p }
    return
  }
  yard.ties.push({ type: 'knot', q: snap(p), r: knotSize() })
  ghost.visible = false
  showTies()
  refresh()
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
  } else {
    drag.b = p
    const dx = drag.b[0] - drag.a[0]
    const dy = drag.b[1] - drag.a[1]
    showGuide(Math.hypot(dx, dy) > 0.04 ? chord(yard.poly, drag.a, snapDir(dx, dy)) : null)
  }
})

// A ring under the pointer shows where a knot will go, or which tie a click removes.
function hover(p) {
  const on = p && !yard.busy && !yard.revealed && yard.tool !== 'fold' && inside(yard.poly, p)
  const old = on ? tieAt(p) : -1
  ghost.visible = !!on && (old >= 0 ? yard.ties[old].type === 'knot' : yard.tool !== 'cord')
  canvas.style.cursor = on ? 'pointer' : yard.tool === 'fold' && p && inside(yard.poly, p) && !yard.revealed ? 'grab' : ''
  if (!ghost.visible) return
  const q = old >= 0 ? yard.ties[old].q : snap(p)
  const r = old >= 0 ? yard.ties[old].r : knotSize()
  ghost.position.copy(world(q, stackHeight() + (old >= 0 ? 0.09 : 0.012)))
  ghost.scale.setScalar(r * CL)
  ghost.material.color.set(old >= 0 ? 0xff9d6e : 0xfff1c9)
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
  if (!d) return
  if (d.kind === 'cord') {
    const dx = d.b[0] - d.a[0]
    const dy = d.b[1] - d.a[1]
    const seg = Math.hypot(dx, dy) > 0.04 ? chord(yard.poly, d.a, snapDir(dx, dy)) : null
    if (seg) {
      yard.ties.push({ type: 'cord', a: seg[0], b: seg[1], w: 0.018 })
      showTies()
      refresh()
    }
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
    thud()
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
  if (yard.busy || !yard.folds.length || yard.ties.length || yard.dips.length) return
  yard.busy = true
  const f = yard.folds.pop()
  yard.active = { c: f.c, n: f.n, theta: Math.PI }
  await tween(420, (t) => {
    yard.active.theta = Math.PI * (1 - t)
    dirty = true
  })
  yard.active = null
  yard.poly = polyFromFolds()
  dirty = true
  yard.busy = false
  refresh()
}

let wet = 0

async function dip() {
  if (yard.busy || yard.revealed || yard.dips.length >= MAX_DIPS) return
  yard.busy = true
  refresh()
  const c = centroid(yard.poly)
  const tx = POT.x - (c[0] - 0.5) * CL
  const tz = POT.z - (c[1] - 0.5) * CL
  const g = clothGroup.position
  ghost.visible = false
  await tween(260, (t) => (g.y = 1.45 * t))
  await tween(420, (t) => g.set(tx * t, 1.45, tz * t))
  await tween(300, (t) => (g.y = 1.45 - 1.3 * t), (t) => t * t)
  splash()
  yard.dips.push(yard.ties.map((t) => ({ ...t })))
  repaint()
  showTies()
  wet = 1
  await tween(240, () => {})
  await tween(340, (t) => (g.y = 0.15 + 1.3 * t))
  await tween(420, (t) => g.set(tx * (1 - t), 1.45, tz * (1 - t)))
  await tween(260, (t) => (g.y = 1.45 * (1 - t)))
  g.set(0, 0, 0)
  yard.busy = false
  refresh()
}

async function reveal() {
  if (yard.busy || yard.revealed) return
  yard.busy = true
  refresh()
  const made = dyeLevels(yard.folds, yard.dips, 64)
  const order = ORDERS[yard.order]
  const wanted = dyeLevels(order.folds, order.dips, 64)
  await tween(260, (t) => tieGroup.scale.setScalar(1 - t))
  yard.ties = []
  showTies()
  tieGroup.scale.setScalar(1)
  while (yard.folds.length) {
    const f = yard.folds.pop()
    yard.active = { c: f.c, n: f.n, theta: Math.PI }
    await tween(560, (t) => {
      yard.active.theta = Math.PI * (1 - t)
      dirty = true
    })
    yard.active = null
    thud()
  }
  yard.poly = SQUARE
  dirty = true
  yard.revealed = true
  yard.busy = false
  const pct = Math.round(match(made, wanted) * 100)
  const line = pct >= 90 ? 'She is delighted. Full price.' : pct >= 60 ? 'Close. She takes it for less.' : 'Not what she ordered.'
  $('result').innerHTML = `${pct}% match<small>${line}</small>`
  $('result').style.display = 'block'
  refresh()
}

function fresh() {
  if (yard.busy) return
  Object.assign(yard, { folds: [], poly: SQUARE, active: null, ties: [], dips: [], revealed: false })
  $('result').style.display = 'none'
  wet = 0
  repaint()
  showTies()
  dirty = true
  refresh()
}

function setOrder(i) {
  yard.order = i % ORDERS.length
  const o = ORDERS[yard.order]
  $('order-n').textContent = `Order ${yard.order + 1} of ${ORDERS.length}`
  $('order-name').textContent = o.name
  $('order-note').textContent = o.note
  const c = $('order-cloth')
  const small = document.createElement('canvas')
  small.width = small.height = 176
  paintCloth(small.getContext('2d'), dyeLevels(o.folds, o.dips, 176), 176)
  c.getContext('2d').drawImage(small, 0, 0)
  fresh()
}

// ---------- sound ----------

let audio = null
function ctx() {
  audio ||= new (window.AudioContext || window.webkitAudioContext)()
  if (audio.state === 'suspended') audio.resume()
  return audio
}
function noiseBurst(seconds, from, to, gain) {
  const a = ctx()
  const buf = a.createBuffer(1, a.sampleRate * seconds, a.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2
  const src = a.createBufferSource()
  src.buffer = buf
  const f = a.createBiquadFilter()
  f.type = 'lowpass'
  f.frequency.setValueAtTime(from, a.currentTime)
  f.frequency.exponentialRampToValueAtTime(to, a.currentTime + seconds)
  const g = a.createGain()
  g.gain.value = gain
  src.connect(f).connect(g).connect(a.destination)
  src.start()
}
const thud = () => noiseBurst(0.16, 900, 140, 0.35)
function splash() {
  noiseBurst(0.7, 2600, 300, 0.5)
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

// ---------- interface ----------

const $ = (id) => document.getElementById(id)
const say = (text) => ($('hint').textContent = text)

function refresh() {
  const { folds, ties, dips, busy, revealed } = yard
  for (const b of document.querySelectorAll('[data-tool]')) {
    b.classList.toggle('on', b.dataset.tool === yard.tool)
    b.disabled = revealed
  }
  $('open').disabled = busy || revealed || !folds.length || ties.length > 0 || dips.length > 0
  $('dip').disabled = busy || revealed || dips.length >= MAX_DIPS
  $('dip').textContent = dips.length ? `Dip again (${dips.length})` : 'Dip'
  $('reveal').disabled = busy || revealed || (!folds.length && !dips.length)
  $('again').disabled = busy
  $('next').style.display = revealed ? '' : 'none'
  if (busy) return
  if (revealed) say('Your cloth. Try the order again, or take the next one.')
  else if (!folds.length && !dips.length && !ties.length) say('Drag one side of the cloth across to fold it.')
  else if (!dips.length && !ties.length) say('Fold again, or pick Knot and click the cloth to tie it.')
  else if (!dips.length) say('Dip it in the indigo. Whatever is tied stays white.')
  else if (dips.length < FULL_DIPS) say(`Dip ${dips.length} of ${FULL_DIPS}. More dips, deeper blue. Untie a knot now and it comes out pale.`)
  else say('Deep indigo. Unfold it and see what you made.')
}

for (const b of document.querySelectorAll('[data-tool]')) {
  b.addEventListener('click', () => {
    yard.tool = b.dataset.tool
    refresh()
  })
}
$('open').addEventListener('click', openFold)
$('dip').addEventListener('click', dip)
$('reveal').addEventListener('click', reveal)
$('again').addEventListener('click', fresh)
$('next').addEventListener('click', () => setOrder(yard.order + 1))

function fit() {
  const w = window.innerWidth
  const h = window.innerHeight
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  const half = Math.tan((camera.fov * Math.PI) / 360)
  // keep the cloth and the pot in view whatever the window's shape
  const dist = Math.max(2.95 / (half * camera.aspect), 2.05 / half)
  camera.position.set(LOOK.x, dist * 0.82, LOOK.z + dist * 0.57)
  camera.lookAt(LOOK)
  camera.updateProjectionMatrix()
}
window.addEventListener('resize', fit)

let last = performance.now()
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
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
  clothMat.color.setScalar(1 - 0.24 * wet)
  clothMat.roughness = 0.93 - 0.45 * wet
  froth.rotation.z = now * 0.00006
  if (dirty) layout()
  renderer.render(scene, camera)
  requestAnimationFrame(frame)
}

fit()
setOrder(0)
requestAnimationFrame(frame)

if (import.meta.env.DEV) window.yard = yard
