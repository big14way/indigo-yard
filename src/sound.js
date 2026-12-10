// Every sound is made here with the Web Audio API; there are no audio files.

let audio = null
let master = null
let muted = false
let airOn = false
let tap = null

function ctx() {
  if (!audio) {
    audio = new (window.AudioContext || window.webkitAudioContext)()
    master = audio.createGain()
    master.gain.value = muted ? 0 : 0.9
    // a limiter, so sounds that land together never clip
    const limit = audio.createDynamicsCompressor()
    limit.threshold.value = -8
    limit.knee.value = 6
    limit.ratio.value = 12
    limit.attack.value = 0.003
    limit.release.value = 0.2
    tap = audio.createAnalyser()
    tap.fftSize = 2048
    master.connect(limit).connect(tap).connect(audio.destination)
  }
  if (audio.state === 'suspended') audio.resume()
  return audio
}

// The loudest sample going out right now, 0 to 1. Used to check the mix.
export function level() {
  if (!tap) return 0
  const d = new Float32Array(tap.fftSize)
  tap.getFloatTimeDomainData(d)
  let peak = 0
  for (const v of d) peak = Math.max(peak, Math.abs(v))
  return peak
}

export function setMuted(on) {
  muted = on
  if (master) master.gain.setTargetAtTime(on ? 0 : 0.9, audio.currentTime, 0.05)
}

function noise(seconds, shape = (t) => (1 - t) ** 2) {
  const a = ctx()
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * seconds), a.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * shape(i / d.length)
  const src = a.createBufferSource()
  src.buffer = buf
  return src
}

function burst(seconds, from, to, gain, type = 'lowpass', delay = 0) {
  const a = ctx()
  const at = a.currentTime + delay
  const src = noise(seconds)
  const f = a.createBiquadFilter()
  f.type = type
  f.frequency.setValueAtTime(from, at)
  f.frequency.exponentialRampToValueAtTime(to, at + seconds)
  const g = a.createGain()
  g.gain.value = gain
  src.connect(f).connect(g).connect(master)
  src.start(at)
}

// A struck wooden key, like a balafon bar.
function bar(freq, delay = 0, gain = 0.22) {
  const a = ctx()
  const at = a.currentTime + delay
  for (const [mult, level, decay] of [
    [1, 1, 0.5],
    [4.02, 0.28, 0.12],
    [9.9, 0.1, 0.05],
  ]) {
    const o = a.createOscillator()
    o.type = 'sine'
    o.frequency.value = freq * mult
    const g = a.createGain()
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(gain * level, at + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, at + decay)
    o.connect(g).connect(master)
    o.start(at)
    o.stop(at + decay + 0.05)
  }
}

export const fold = () => {
  burst(0.18, 1100, 160, 0.3)
  burst(0.06, 3000, 900, 0.08, 'bandpass')
}
export const unfold = () => burst(0.22, 500, 1600, 0.22, 'bandpass')
export const tie = () => {
  burst(0.05, 2400, 700, 0.25, 'bandpass')
  bar(196, 0.02, 0.07)
}
export const untie = () => burst(0.07, 900, 2200, 0.16, 'bandpass')
export const stitch = () => {
  for (let i = 0; i < 4; i++) burst(0.025, 4200, 2600, 0.1, 'bandpass', i * 0.045)
}
export const brush = () => burst(0.16, 1800, 600, 0.08, 'bandpass')
export const click = () => bar(330, 0, 0.06)
export const nope = () => bar(110, 0, 0.1)

export function splash() {
  burst(0.75, 2800, 260, 0.5)
  burst(0.3, 600, 90, 0.4)
  for (let i = 0; i < 5; i++) bar(700 + Math.random() * 900, 0.5 + i * 0.13 + Math.random() * 0.06, 0.02) // drips
}

// The customer's answer: three rising bars for full price, fewer for less.
export function verdict(stars) {
  const scale = [293.66, 349.23, 440, 523.25, 587.33] // D F A C D
  if (stars === 0) {
    bar(196, 0, 0.16)
    bar(174.6, 0.18, 0.16)
    return
  }
  const run = stars === 3 ? [0, 2, 3, 4] : stars === 2 ? [0, 2, 3] : [0, 2]
  run.forEach((n, i) => bar(scale[n], i * 0.11, 0.2))
  if (stars === 3) bar(scale[4] * 1.5, 0.5, 0.12)
}

// Yard air: a soft wind and the odd bird.
export function air() {
  if (airOn) return
  airOn = true
  const a = ctx()
  const src = noise(4, () => 1)
  src.loop = true
  const f = a.createBiquadFilter()
  f.type = 'lowpass'
  f.frequency.value = 420
  const g = a.createGain()
  g.gain.value = 0.035
  const sway = a.createOscillator()
  sway.frequency.value = 0.11
  const depth = a.createGain()
  depth.gain.value = 0.02
  sway.connect(depth).connect(g.gain)
  src.connect(f).connect(g).connect(master)
  src.start()
  sway.start()
  const bird = () => {
    const at = a.currentTime
    const base = 2200 + Math.random() * 1800
    const notes = 2 + Math.floor(Math.random() * 4)
    for (let i = 0; i < notes; i++) {
      const o = a.createOscillator()
      const v = a.createGain()
      const t = at + i * (0.09 + Math.random() * 0.05)
      o.frequency.setValueAtTime(base * (1 + Math.random() * 0.25), t)
      o.frequency.exponentialRampToValueAtTime(base * (0.8 + Math.random() * 0.5), t + 0.07)
      v.gain.setValueAtTime(0, t)
      v.gain.linearRampToValueAtTime(0.012, t + 0.015)
      v.gain.exponentialRampToValueAtTime(0.0001, t + 0.08)
      o.connect(v).connect(master)
      o.start(t)
      o.stop(t + 0.1)
    }
    setTimeout(bird, 3500 + Math.random() * 9000)
  }
  setTimeout(bird, 2500)
}
