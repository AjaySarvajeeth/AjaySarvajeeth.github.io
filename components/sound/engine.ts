/**
 * Opt-in procedural sound design (WebAudio, no audio files). Off by default; the choice persists.
 * The 3D world reports camera speed every frame (wind) and fires one-shot cues; everything is a
 * no-op until the visitor turns sound on.
 */

type Cue = 'materialize' | 'pulse' | 'step' | 'whoosh' | 'tick' | 'approve' | 'reject' | 'blip' | 'warp' | 'teleport' | 'unlock' | 'district' | 'portal'

const KEY = 'sound'
const listeners = new Set<() => void>()

let ctx: AudioContext | null = null
let master: GainNode | null = null
let windGain: GainNode | null = null
let windFilter: BiquadFilterNode | null = null
let echo: DelayNode | null = null
let noise: AudioBuffer | null = null
let enabled = false
let speed = 0
let lastStep = 0
// Explore-mode ambience beds (silent until setAmbience/setBoard raise them)
let waterGain: GainNode | null = null
let leavesGain: GainNode | null = null
let humGain: GainNode | null = null
let boardGain: GainNode | null = null
let boardOsc: OscillatorNode | null = null

function emit() {
  listeners.forEach((l) => l())
}

function noiseBuffer(c: AudioContext) {
  const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return buf
}

function build() {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return false
  const c = new AC()
  ctx = c
  noise = noiseBuffer(c)
  master = c.createGain()
  master.gain.value = 0
  master.connect(c.destination)

  // A short feedback echo gives the one-shots some space
  echo = c.createDelay(1)
  echo.delayTime.value = 0.23
  const fb = c.createGain()
  fb.gain.value = 0.32
  const wet = c.createGain()
  wet.gain.value = 0.35
  echo.connect(fb).connect(echo)
  echo.connect(wet).connect(master)

  // Ambient pad: detuned low drones through a slowly breathing low-pass
  const padFilter = c.createBiquadFilter()
  padFilter.type = 'lowpass'
  padFilter.frequency.value = 420
  padFilter.Q.value = 0.7
  const padGain = c.createGain()
  padGain.gain.value = 0.05
  padFilter.connect(padGain).connect(master)
  for (const [freq, type, detune] of [
    [55, 'sine', 0],
    [82.41, 'triangle', 6],
    [110, 'sine', -7]
  ] as const) {
    const o = c.createOscillator()
    o.type = type
    o.frequency.value = freq
    o.detune.value = detune
    const g = c.createGain()
    g.gain.value = freq > 100 ? 0.35 : 0.6
    o.connect(g).connect(padFilter)
    o.start()
  }
  const lfo = c.createOscillator()
  lfo.frequency.value = 0.07
  const lfoAmt = c.createGain()
  lfoAmt.gain.value = 180
  lfo.connect(lfoAmt).connect(padFilter.frequency)
  lfo.start()

  // Wind: band-passed noise whose level follows the camera's speed
  const w = c.createBufferSource()
  w.buffer = noise
  w.loop = true
  windFilter = c.createBiquadFilter()
  windFilter.type = 'bandpass'
  windFilter.frequency.value = 600
  windFilter.Q.value = 0.8
  windGain = c.createGain()
  windGain.gain.value = 0
  w.connect(windFilter).connect(windGain).connect(master)
  w.start()

  // Water: low rumble + hiss; leaves: airy high band; portal: detuned low hum; board: whine
  const bed = (filters: Array<[BiquadFilterType, number, number]>) => {
    const src = c.createBufferSource()
    src.buffer = noise
    src.loop = true
    let node: AudioNode = src
    for (const [type, f, q] of filters) {
      const bq = c.createBiquadFilter()
      bq.type = type
      bq.frequency.value = f
      bq.Q.value = q
      node = node.connect(bq)
    }
    const g = c.createGain()
    g.gain.value = 0
    node.connect(g).connect(master!)
    src.start(0, Math.random())
    return g
  }
  waterGain = bed([['lowpass', 1400, 0.5], ['highpass', 180, 0.6]])
  leavesGain = bed([['bandpass', 3200, 0.6]])
  humGain = c.createGain()
  humGain.gain.value = 0
  humGain.connect(master)
  for (const [f, d] of [
    [73.42, 0],
    [110, 8],
    [146.83, -6]
  ]) {
    const o = c.createOscillator()
    o.type = 'sawtooth'
    o.frequency.value = f
    o.detune.value = d
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 420
    const g = c.createGain()
    g.gain.value = 0.25
    o.connect(lp).connect(g).connect(humGain)
    o.start()
  }
  boardOsc = c.createOscillator()
  boardOsc.type = 'triangle'
  boardOsc.frequency.value = 140
  const boardLp = c.createBiquadFilter()
  boardLp.type = 'lowpass'
  boardLp.frequency.value = 900
  boardGain = c.createGain()
  boardGain.gain.value = 0
  boardOsc.connect(boardLp).connect(boardGain).connect(master)
  boardOsc.start()

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return
    if (document.hidden) void ctx.suspend()
    else if (enabled) void ctx.resume()
  })
  return true
}

function env(g: GainNode, t: number, peak: number, attack: number, release: number) {
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(peak, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + release)
}

type ToneOptions = { type?: OscillatorType; peak?: number; attack?: number; release?: number; send?: number }

function tone(freq: number, at: number, { type = 'sine', peak = 0.08, attack = 0.005, release = 0.25, send = 0.4 }: ToneOptions = {}) {
  if (!ctx || !master) return
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(freq, at)
  const g = ctx.createGain()
  env(g, at, peak, attack, release)
  o.connect(g).connect(master)
  if (echo && send > 0) {
    const s = ctx.createGain()
    s.gain.value = send
    g.connect(s).connect(echo)
  }
  o.start(at)
  o.stop(at + attack + release + 0.05)
}

type BurstOptions = { freq?: number; q?: number; peak?: number; attack?: number; release?: number; sweepTo?: number }

function burst(at: number, { freq = 800, q = 1, peak = 0.1, attack = 0.01, release = 0.3, sweepTo = 0 }: BurstOptions = {}) {
  if (!ctx || !master || !noise) return
  const src = ctx.createBufferSource()
  src.buffer = noise
  const f = ctx.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.setValueAtTime(freq, at)
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, at + attack + release)
  f.Q.value = q
  const g = ctx.createGain()
  env(g, at, peak, attack, release)
  src.connect(f).connect(g).connect(master)
  src.start(at, Math.random())
  src.stop(at + attack + release + 0.05)
}

export const sound = {
  isEnabled: () => enabled,

  /** Restores the saved preference; audio itself starts on the next user gesture (autoplay rules). */
  init() {
    try {
      if (localStorage.getItem(KEY) !== 'on') return () => {}
    } catch {
      return () => {}
    }
    const resume = () => {
      cleanup()
      sound.setEnabled(true)
    }
    const cleanup = () => {
      window.removeEventListener('pointerdown', resume)
      window.removeEventListener('keydown', resume)
    }
    window.addEventListener('pointerdown', resume)
    window.addEventListener('keydown', resume)
    return cleanup
  },

  setEnabled(on: boolean) {
    if (on && !ctx && !build()) return
    enabled = on
    try {
      localStorage.setItem(KEY, on ? 'on' : 'off')
    } catch {}
    const c = ctx
    if (c && master) {
      const t = c.currentTime
      master.gain.cancelScheduledValues(t)
      master.gain.setTargetAtTime(on ? 0.9 : 0, t, 0.25)
      if (on) void c.resume().then(() => sound.play('blip'))
      else window.setTimeout(() => !enabled && c.suspend(), 900)
    }
    emit()
  },

  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },

  /** Camera speed (world units/s), called every frame by the 3D scene */
  setSpeed(v: number) {
    if (!enabled || !ctx || !windGain || !windFilter) return
    speed += (v - speed) * 0.08
    const level = Math.min(1, Math.max(0, (speed - 1.5) / 14))
    windGain.gain.setTargetAtTime(level * 0.11, ctx.currentTime, 0.08)
    windFilter.frequency.setTargetAtTime(500 + level * 1600, ctx.currentTime, 0.1)
  },

  /** Explore ambience levels, 0..1 each (water near the spring, leaves under trees, the portal's hum) */
  setAmbience({ water = 0, leaves = 0, hum = 0 }: { water?: number; leaves?: number; hum?: number }) {
    if (!enabled || !ctx) return
    const t = ctx.currentTime
    waterGain?.gain.setTargetAtTime(water * 0.16, t, 0.3)
    leavesGain?.gain.setTargetAtTime(leaves * 0.035, t, 0.5)
    humGain?.gain.setTargetAtTime(hum * 0.05, t, 0.3)
  },

  /** Hoverboard whine that rises with speed (0 when not riding) */
  setBoard(v: number) {
    if (!enabled || !ctx || !boardGain || !boardOsc) return
    const t = ctx.currentTime
    boardGain.gain.setTargetAtTime(v > 0.01 ? 0.03 + Math.min(v, 11) * 0.004 : 0, t, 0.15)
    boardOsc.frequency.setTargetAtTime(120 + Math.min(v, 11) * 22, t, 0.12)
  },

  /** Footstep that sounds like the ground: soft swish on grass, a click on stone */
  step(surface: 'grass' | 'stone') {
    if (!enabled || !ctx || ctx.state !== 'running') return
    const now = performance.now()
    if (now - lastStep < 140) return
    lastStep = now
    const t = ctx.currentTime + 0.01
    if (surface === 'grass') burst(t, { freq: 2400 + Math.random() * 800, q: 0.7, peak: 0.035, attack: 0.01, release: 0.12 })
    else {
      burst(t, { freq: 900 + Math.random() * 200, q: 2.5, peak: 0.05, attack: 0.002, release: 0.05 })
      tone(180 + Math.random() * 30, t, { peak: 0.02, release: 0.05, send: 0 })
    }
  },

  play(cue: Cue) {
    if (!enabled || !ctx || ctx.state !== 'running') return
    const t = ctx.currentTime + 0.01
    switch (cue) {
      case 'materialize':
        // Rising shimmer as the hologram scans in
        ;[880, 1108.73, 1318.51, 1760].forEach((f, i) => tone(f, t + i * 0.09, { peak: 0.035, release: 0.6, send: 0.6 }))
        burst(t, { freq: 3000, q: 4, peak: 0.03, attack: 0.25, release: 0.6, sweepTo: 7000 })
        break
      case 'pulse':
        tone(70, t, { peak: 0.14, attack: 0.01, release: 0.7, send: 0.2 })
        tone(140, t, { type: 'triangle', peak: 0.03, release: 0.4, send: 0.3 })
        break
      case 'step': {
        // Rate-limited so a fast scroll doesn't turn into a drum roll
        const now = performance.now()
        if (now - lastStep < 140) return
        lastStep = now
        burst(t, { freq: 180 + Math.random() * 60, q: 1.2, peak: 0.05, attack: 0.003, release: 0.09 })
        break
      }
      case 'whoosh':
        burst(t, { freq: 300, q: 0.9, peak: 0.16, attack: 0.45, release: 0.7, sweepTo: 4200 })
        tone(220, t + 0.9, { type: 'triangle', peak: 0.05, release: 0.5, send: 0.6 })
        break
      case 'tick':
        tone(1800, t, { type: 'square', peak: 0.012, attack: 0.001, release: 0.03, send: 0 })
        break
      case 'blip':
        tone(660, t, { peak: 0.05, release: 0.12, send: 0.3 })
        tone(990, t + 0.07, { peak: 0.04, release: 0.18, send: 0.3 })
        break
      case 'approve':
        ;[523.25, 659.25, 783.99].forEach((f, i) => tone(f, t + i * 0.07, { type: 'triangle', peak: 0.05, release: 0.3 }))
        break
      case 'warp':
        burst(t, { freq: 200, q: 1.2, peak: 0.14, attack: 0.18, release: 0.5, sweepTo: 5000 })
        tone(110, t, { type: 'sawtooth', peak: 0.03, attack: 0.15, release: 0.45, send: 0.5 })
        break
      case 'teleport':
        ;[1318.51, 987.77, 659.25, 493.88].forEach((f, i) => tone(f, t + i * 0.06, { type: 'triangle', peak: 0.04, release: 0.25, send: 0.6 }))
        burst(t, { freq: 6000, q: 3, peak: 0.04, attack: 0.3, release: 0.4, sweepTo: 600 })
        break
      case 'unlock':
        ;[523.25, 783.99, 1046.5, 1567.98].forEach((f, i) => tone(f, t + i * 0.08, { peak: 0.045, release: 0.5, send: 0.6 }))
        break
      case 'district':
        tone(196, t, { type: 'triangle', peak: 0.05, attack: 0.04, release: 0.9, send: 0.6 })
        tone(293.66, t + 0.12, { type: 'triangle', peak: 0.04, attack: 0.04, release: 0.9, send: 0.6 })
        break
      case 'portal':
        burst(t, { freq: 400, q: 4, peak: 0.12, attack: 0.4, release: 0.9, sweepTo: 3000 })
        ;[293.66, 440, 587.33].forEach((f, i) => tone(f, t + 0.3 + i * 0.1, { peak: 0.04, release: 0.6, send: 0.7 }))
        break
      case 'reject':
        tone(330, t, { type: 'sawtooth', peak: 0.03, release: 0.18, send: 0.1 })
        tone(247, t + 0.12, { type: 'sawtooth', peak: 0.03, release: 0.3, send: 0.1 })
        break
    }
  }
}
