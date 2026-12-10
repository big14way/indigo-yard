// The dyer's yard: earth, mat, vat, wall, drying line and afternoon light.
// Everything here is drawn in code; there are no image or model files.

import * as THREE from 'three'

export function drawn(size, draw, repeat = 1) {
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

const rand = (a, b) => a + Math.random() * (b - a)

// Soft patches of colour that wrap round the edges, so the tile has no seam.
function patches(g, s, n, rMin, rMax, colours) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * s
    const y = Math.random() * s
    const r = rand(rMin, rMax)
    const colour = colours[(Math.random() * colours.length) | 0]
    for (const ox of [-s, 0, s]) {
      for (const oy of [-s, 0, s]) {
        if (x + ox + r < 0 || x + ox - r > s || y + oy + r < 0 || y + oy - r > s) continue
        const patch = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r)
        patch.addColorStop(0, colour)
        patch.addColorStop(1, colour.replace(/[\d.]+\)$/, '0)'))
        g.fillStyle = patch
        g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2)
      }
    }
  }
}

function speckle(g, s, n, colours, rMin, rMax) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colours[(Math.random() * colours.length) | 0]
    g.beginPath()
    g.arc(Math.random() * s, Math.random() * s, rand(rMin, rMax), 0, 7)
    g.fill()
  }
}

const POT_PROFILE = [
  [0.9, 0],
  [1.26, 0.1],
  [1.45, 0.4],
  [1.43, 0.64],
  [1.31, 0.82],
  [1.38, 0.9],
  [1.33, 0.93],
].map(([r, y]) => new THREE.Vector2(r, y))

function clayTexture() {
  return drawn(512, (g, s) => {
    const base = g.createLinearGradient(0, 0, 0, s)
    base.addColorStop(0, '#a8603a')
    base.addColorStop(0.55, '#96502e')
    base.addColorStop(1, '#6f3a22')
    g.fillStyle = base
    g.fillRect(0, 0, s, s)
    speckle(g, s, 2600, ['rgba(70,30,14,0.10)', 'rgba(220,150,100,0.08)'], 0.6, 3)
    // throwing rings left by the potter's hands
    for (let y = 0; y < s; y += rand(5, 13)) {
      g.fillStyle = `rgba(60,26,12,${rand(0.03, 0.09)})`
      g.fillRect(0, y, s, rand(1, 3))
    }
    // years of indigo running down from the rim
    for (let i = 0; i < 30; i++) {
      const x = Math.random() * s
      const top = s * rand(0.1, 0.2)
      const len = s * rand(0.06, 0.38)
      const w = rand(2, 7)
      const run = g.createLinearGradient(0, top, 0, top + len)
      run.addColorStop(0, 'rgba(18,28,84,0.7)')
      run.addColorStop(1, 'rgba(18,28,84,0)')
      g.fillStyle = run
      g.fillRect(x, top, w, len)
    }
    g.fillStyle = 'rgba(16,24,72,0.8)'
    g.fillRect(0, 0, s, s * 0.17)
  })
}

function makePot(scale, liquidY) {
  const pot = new THREE.Group()
  const clay = new THREE.Mesh(
    new THREE.LatheGeometry(POT_PROFILE, 72),
    new THREE.MeshStandardMaterial({ map: clayTexture(), roughness: 0.9, side: THREE.DoubleSide }),
  )
  clay.castShadow = clay.receiveShadow = true
  const liquid = new THREE.Mesh(
    new THREE.CircleGeometry(1.34, 64),
    new THREE.MeshStandardMaterial({ color: 0x111a55, roughness: 0.12, metalness: 0.1 }),
  )
  liquid.rotation.x = -Math.PI / 2
  liquid.position.y = liquidY
  liquid.receiveShadow = true
  pot.add(clay, liquid)
  pot.scale.setScalar(scale)
  return pot
}

// The "flower": coppery-blue foam that gathers on a healthy indigo vat.
function flowerTexture() {
  return drawn(512, (g, s) => {
    g.clearRect(0, 0, s, s)
    const bubble = (x, y, r) => {
      g.fillStyle = 'rgba(64,88,180,0.30)'
      g.strokeStyle = Math.random() < 0.35 ? 'rgba(206,150,116,0.6)' : 'rgba(140,166,240,0.6)'
      g.lineWidth = 1
      g.beginPath()
      g.arc(x, y, r, 0, 7)
      g.fill()
      g.stroke()
      g.fillStyle = 'rgba(230,236,255,0.5)'
      g.beginPath()
      g.arc(x - r * 0.3, y - r * 0.3, r * 0.18, 0, 7)
      g.fill()
    }
    const rafts = [
      [0.4, 0.42, 0.17, 240],
      [0.66, 0.62, 0.1, 110],
      [0.3, 0.7, 0.07, 60],
    ]
    for (const [cx, cy, spread, n] of rafts) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 7
        const d = Math.sqrt(Math.random()) * spread * s * (0.6 + 0.4 * Math.sin(a * 3) ** 2)
        bubble(cx * s + Math.cos(a) * d, cy * s + Math.sin(a) * d, rand(2, 7.5))
      }
    }
    for (let i = 0; i < 150; i++) {
      const a = Math.random() * 7
      const d = (s / 2) * rand(0.9, 0.985)
      bubble(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, rand(1.5, 5))
    }
  })
}

// Soft blots of spilled indigo on the earth.
function stainTexture() {
  return drawn(256, (g, s) => {
    g.clearRect(0, 0, s, s)
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * 7
      const d = s * rand(0.12, 0.46)
      const x = s / 2 + Math.cos(a) * d
      const y = s / 2 + Math.sin(a) * d
      const r = rand(3, 20) * (1 - d / s)
      const blot = g.createRadialGradient(x, y, 0, x, y, r)
      blot.addColorStop(0, `rgba(22,30,86,${rand(0.3, 0.6)})`)
      blot.addColorStop(1, 'rgba(22,30,86,0)')
      g.fillStyle = blot
      g.fillRect(x - r, y - r, r * 2, r * 2)
    }
  })
}

function leafTexture() {
  const t = drawn(512, (g, s) => {
    g.clearRect(0, 0, s, s)
    g.fillStyle = '#000'
    for (let i = 0; i < 760; i++) {
      const a = Math.random() * 7
      const d = Math.sqrt(Math.random()) * s * 0.47
      g.save()
      g.translate(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d)
      g.rotate(Math.random() * 7)
      g.beginPath()
      g.ellipse(0, 0, rand(5, 11), rand(2.5, 5), 0, 0, 7)
      g.fill()
      g.restore()
    }
  })
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}

export function buildYard(scene, { clothSize, potAt, potScale, liquidY }) {
  // sky and haze
  const sky = drawn(256, (g, s) => {
    const fade = g.createLinearGradient(0, 0, 0, s)
    fade.addColorStop(0, '#8fb4d6')
    fade.addColorStop(0.5, '#cfd9d2')
    fade.addColorStop(1, '#f1d3a4')
    g.fillStyle = fade
    g.fillRect(0, 0, s, s)
  })
  sky.wrapS = sky.wrapT = THREE.ClampToEdgeWrapping
  scene.background = sky
  scene.fog = new THREE.Fog(0xe9c79c, 16, 60)

  // earth
  const earth = drawn(
    1024,
    (g, s) => {
      g.fillStyle = '#a58c70'
      g.fillRect(0, 0, s, s)
      patches(g, s, 70, 60, 190, ['rgba(104,78,56,0.24)', 'rgba(214,186,150,0.22)'])
      speckle(g, s, 9000, ['rgba(70,40,22,0.14)', 'rgba(222,174,124,0.12)', 'rgba(120,76,48,0.14)'], 0.6, 2.6)
      speckle(g, s, 240, ['rgba(74,44,26,0.3)', 'rgba(190,150,116,0.3)'], 2.5, 5.5) // pebbles
    },
    5,
  )
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(70, 50), new THREE.MeshStandardMaterial({ map: earth, roughness: 1 }))
  ground.rotation.x = -Math.PI / 2
  ground.position.set(1, -0.06, -6)
  ground.receiveShadow = true
  scene.add(ground)

  // raffia mat
  const weave = drawn(512, (g, s) => {
    g.fillStyle = '#cba562'
    g.fillRect(0, 0, s, s)
    const n = 40
    const step = s / n
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const over = (i + j) % 2 === 0
        g.fillStyle = over ? `rgba(244,216,160,${rand(0.25, 0.5)})` : `rgba(104,70,30,${rand(0.2, 0.4)})`
        g.fillRect(i * step + 0.5, j * step + 0.5, step - 1, step - 1)
      }
    }
    // dyed border bands
    g.strokeStyle = 'rgba(120,52,30,0.75)'
    g.lineWidth = s * 0.018
    g.strokeRect(s * 0.035, s * 0.035, s * 0.93, s * 0.93)
    g.strokeStyle = 'rgba(40,48,110,0.6)'
    g.lineWidth = s * 0.008
    g.strokeRect(s * 0.06, s * 0.06, s * 0.88, s * 0.88)
  })
  const mat = new THREE.Mesh(
    new THREE.BoxGeometry(clothSize + 0.56, 0.05, clothSize + 0.56),
    new THREE.MeshStandardMaterial({ map: weave, roughness: 0.95 }),
  )
  mat.position.y = -0.032
  mat.receiveShadow = mat.castShadow = true
  scene.add(mat)

  // the working vat
  const pot = makePot(potScale, liquidY)
  pot.position.copy(potAt)
  const froth = new THREE.Mesh(
    new THREE.CircleGeometry(1.34, 64),
    new THREE.MeshBasicMaterial({ map: flowerTexture(), transparent: true, opacity: 0.95, depthWrite: false }),
  )
  froth.rotation.x = -Math.PI / 2
  froth.position.y = liquidY + 0.004
  pot.add(froth)
  const ripples = [0, 1, 2].map(() => {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.96, 1, 64),
      new THREE.MeshBasicMaterial({ color: 0x7f9bea, transparent: true, opacity: 0 }),
    )
    m.rotation.x = -Math.PI / 2
    m.position.y = liquidY + 0.008
    pot.add(m)
    return m
  })
  scene.add(pot)

  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.9 })
  const paddle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.6, 10), wood)
  paddle.position.set(potAt.x + 0.74 * potScale + 0.2, 1.1, potAt.z - 0.7 * potScale)
  paddle.rotation.set(0.5, 0, -0.62)
  paddle.castShadow = true
  scene.add(paddle)

  // older vats resting at the back
  for (const [x, z, k] of [
    [-2.7, -2.0, 0.46],
    [-3.75, -1.25, 0.34],
    [5.6, -0.2, 0.42],
  ]) {
    const small = makePot(k, 0.8)
    small.position.set(x, -0.04, z)
    scene.add(small)
  }

  // spilled dye
  const stains = stainTexture()
  for (const [x, z, size, turn] of [
    [potAt.x, potAt.z, 4.2, 0],
    [-2.9, -1.7, 2.4, 1],
    [1.2, -2.6, 6.5, 2.2],
    [5.6, -0.2, 2.0, 4],
  ]) {
    const blot = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ map: stains, transparent: true, opacity: 0.55, depthWrite: false }),
    )
    blot.rotation.set(-Math.PI / 2, 0, turn)
    blot.position.set(x, -0.052, z)
    scene.add(blot)
  }

  // compound wall
  const plaster = drawn(1024, (g, s) => {
    g.fillStyle = '#d2a67a'
    g.fillRect(0, 0, s, s)
    patches(g, s, 50, 50, 170, ['rgba(160,104,64,0.3)', 'rgba(226,176,128,0.28)'])
    speckle(g, s, 5000, ['rgba(96,56,30,0.12)', 'rgba(240,200,150,0.1)'], 0.6, 2.4)
    // hand-laid courses
    for (let y = s * 0.08; y < s; y += s * 0.105) {
      g.strokeStyle = 'rgba(100,60,34,0.16)'
      g.lineWidth = 2
      g.beginPath()
      g.moveTo(0, y)
      for (let x = 32; x < s; x += 32) g.lineTo(x, y + rand(-3, 3))
      g.lineTo(s, y)
      g.stroke()
    }
    // rain-splashed, darker foot
    const foot = g.createLinearGradient(0, s * 0.72, 0, s)
    foot.addColorStop(0, 'rgba(92,52,30,0)')
    foot.addColorStop(1, 'rgba(92,52,30,0.55)')
    g.fillStyle = foot
    g.fillRect(0, s * 0.72, s, s * 0.28)
  })
  plaster.repeat.set(5, 1)
  const wall = new THREE.Mesh(new THREE.BoxGeometry(46, 2.9, 0.5), new THREE.MeshStandardMaterial({ map: plaster, roughness: 1 }))
  wall.position.set(1, 1.39, -4.6)
  wall.receiveShadow = wall.castShadow = true
  scene.add(wall)
  const coping = new THREE.Mesh(new THREE.BoxGeometry(46, 0.12, 0.62), new THREE.MeshStandardMaterial({ color: 0x8a5632, roughness: 1 }))
  coping.position.set(1, 2.88, -4.6)
  coping.castShadow = true
  scene.add(coping)

  // trees over the wall
  const leaf = new THREE.MeshStandardMaterial({ color: 0x4f6b35, roughness: 1 })
  const leafDark = new THREE.MeshStandardMaterial({ color: 0x3c5630, roughness: 1 })
  for (const [x, y, z, r] of [
    [-9, 4.3, -8.5, 2.6],
    [-6.6, 3.7, -9.5, 2.1],
    [-11.5, 3.5, -9, 2.2],
    [7.5, 4.6, -9, 2.9],
    [10.4, 3.8, -8.4, 2.2],
    [5.2, 3.6, -10, 2.0],
    [15, 4.2, -9.5, 2.8],
    [-16, 4.4, -9.5, 3],
  ]) {
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), Math.random() < 0.5 ? leaf : leafDark)
    crown.position.set(x, y, z)
    crown.scale.y = 0.78
    scene.add(crown)
  }

  // drying line
  const LINE_Z = -3.3
  const LINE_Y = 2.0
  const X0 = -3.5
  const X1 = 7.6
  const sag = (x) => LINE_Y - 0.2 * (1 - ((x - (X0 + X1) / 2) / ((X1 - X0) / 2)) ** 2)
  for (const x of [X0, X1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, LINE_Y + 0.25, 10), wood)
    pole.position.set(x, (LINE_Y + 0.25) / 2 - 0.06, LINE_Z)
    pole.castShadow = true
    scene.add(pole)
  }
  const ropePts = []
  for (let i = 0; i <= 24; i++) {
    const x = X0 + ((X1 - X0) * i) / 24
    ropePts.push(new THREE.Vector3(x, sag(x), LINE_Z))
  }
  const rope = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ropePts), 48, 0.014, 6),
    new THREE.MeshStandardMaterial({ color: 0xd8c49a, roughness: 1 }),
  )
  rope.castShadow = true
  scene.add(rope)

  const HUNG = 1.12
  const SLOTS = 7
  const hung = []
  for (let i = 0; i < SLOTS; i++) {
    const x = X0 + 1.0 + i * ((X1 - X0 - 2.0) / (SLOTS - 1))
    const geo = new THREE.PlaneGeometry(HUNG, HUNG, 6, 6)
    geo.translate(0, -HUNG / 2, 0)
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }))
    mesh.position.set(x, sag(x) - 0.01, LINE_Z)
    mesh.rotation.y = rand(-0.07, 0.07)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.visible = false
    mesh.userData = { rest: geo.attributes.position.array.slice(), phase: Math.random() * 7, born: 0 }
    scene.add(mesh)
    hung.push(mesh)
  }
  let nextSlot = 0

  // Hang a finished cloth on the line. Returns false when the line is full.
  function hang(source, slot = -1) {
    if (slot < 0) {
      slot = hung.findIndex((m) => !m.visible)
      if (slot < 0) slot = nextSlot++ % SLOTS // the oldest comes down
    }
    const copy = document.createElement('canvas')
    copy.width = copy.height = 256
    copy.getContext('2d').drawImage(source, 0, 0, 256, 256)
    const mesh = hung[slot]
    mesh.material.map?.dispose()
    const map = new THREE.CanvasTexture(copy)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    mesh.material.map = map
    mesh.material.needsUpdate = true
    mesh.visible = true
    mesh.userData.born = performance.now()
    return slot
  }

  // light: a warm, low afternoon sun and its shade
  scene.add(new THREE.HemisphereLight(0xd3deff, 0xb48e68, 1.5))
  const sun = new THREE.DirectionalLight(0xffe0b4, 2.6)
  sun.target.position.set(1.2, 0, -1.2)
  sun.position.set(1.2 - 8.4, 15.6, -1.2 + 6.7)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 10, bottom: -9, near: 1, far: 42 })
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.02
  sun.shadow.radius = 7
  scene.add(sun, sun.target)

  // leaves between the sun and the yard, out of view, so their shade falls
  // across the corners of the yard and stirs with the wind
  const leaves = leafTexture()
  const canopy = [
    [-8.6, 0.4, 6.5],
    [2.6, -0.4, 4.6],
    [-10.2, 5.4, 5],
  ].map(([x, z, size], i) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ map: leaves, alphaTest: 0.5, side: THREE.DoubleSide }),
    )
    m.rotation.x = -Math.PI / 2
    m.rotation.z = i * 2.1
    m.position.set(x, 8, z)
    m.castShadow = true
    m.userData = { x, z, phase: i * 1.9 }
    scene.add(m)
    return m
  })

  function update(now) {
    const t = now / 1000
    froth.rotation.z = t * 0.05
    for (const m of canopy) {
      m.position.x = m.userData.x + Math.sin(t * 0.5 + m.userData.phase) * 0.09
      m.position.z = m.userData.z + Math.sin(t * 0.37 + m.userData.phase * 2) * 0.06
    }
    for (const m of hung) {
      if (!m.visible) continue
      const { rest, phase, born } = m.userData
      const pos = m.geometry.attributes.position
      const grow = Math.min(1, (now - born) / 700)
      const drop = 1 - (1 - grow) ** 3
      for (let i = 0; i < pos.count; i++) {
        const x = rest[i * 3]
        const y = rest[i * 3 + 1]
        const down = Math.max(0, -y / HUNG)
        pos.array[i * 3 + 1] = y * drop
        pos.array[i * 3 + 2] = 0.1 * down ** 1.4 * Math.sin(t * 1.15 + phase + x * 1.6) + 0.03 * down * Math.sin(t * 2.3 + phase * 3 + x * 4)
      }
      pos.needsUpdate = true
      m.geometry.computeVertexNormals()
    }
  }

  return { pot, ripples, hang, update, slots: SLOTS }
}
