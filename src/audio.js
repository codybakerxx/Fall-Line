import { Mixer, channels, target } from './mix.js'
import { bikeSound } from './mtb-audio.js'
import { airflow } from './airflow.js'
import { footstep } from './footing.js'
import { Recordings } from './recordings.js'
import { Ambience } from './ambience.js'
let Audition, loading
export { channels }

const groups = {
  jump: 'suit', flip: 'suit', roll: 'suit', hop: 'boots', step: 'boots', land: 'boots',
  deploy: 'canopy', touchdown: 'canopy', haul: 'canopy', bundle: 'canopy', flap: 'canopy',
  strap: 'snow', clip: 'snow', pole: 'snow', shove: 'snow', stomp: 'snow', pop: 'snow', clank: 'grind',
  open: 'doors', shut: 'doors', crack: 'fire', drip: 'cave', chuff: 'train', whistle: 'whistle',
  burner: 'lifts', doors: 'lifts', rollers: 'lifts', splash: 'impact', impact: 'impact', flop: 'impact',
  gate: 'cues',
}

// A small stereo wind tunnel. Continuous layers sample the same noise at
// unrelated offsets and rates. Only discrete contacts spawn new sources.
const unit = (x) => Math.max(0, Math.min(1, x))
const vary = (amount = 0.1) => 1 + (Math.random() * 2 - 1) * amount

export class Sound extends Mixer {
  step = null
  foot = 1

  // Called inside a user gesture, including the sound button on iOS.
  start() {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!Context || !this.enabled || !this.volume || globalThis.document?.hidden) return
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        const c = new Context()
        this.build(c)
        this.ctx = c
        c.onstatechange = () => this.onStateChange?.()
      }
      if (this.ctx.state !== 'running') this.ctx.resume()?.catch(() => {})
    } catch {
      // An unavailable audio device must not prevent a jump.
    }
  }

  build(c) {
    this.stopPreview()
    this.on = this.active = false
    this.recordings = new Recordings(this)
    this.ambience = new Ambience()
    this.wheels = null
    this.hits = new Set()
    this.processors = []
    const noise = (this.noise = c.createBuffer(1, Math.floor(c.sampleRate * 5.29), c.sampleRate))
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

    const master = (this.master = c.createGain())
    master.gain.value = 0
    this.scene = c.createGain()
    this.scene.gain.value = 0
    this.connectChannels(c, this.scene)
    const depth = (this.depth = c.createBiquadFilter())
    depth.frequency.value = Math.min(c.sampleRate * 0.45, 17000)
    depth.Q.value = -3
    const rumbleCut = c.createBiquadFilter()
    rumbleCut.type = 'highpass'
    rumbleCut.frequency.value = 35
    rumbleCut.Q.value = -3
    const compressor = c.createDynamicsCompressor()
    compressor.threshold.value = -13
    compressor.knee.value = 9
    compressor.ratio.value = 4
    compressor.attack.value = 0.006
    compressor.release.value = 0.19
    // Compression has a finite attack time. Round any overlapping impact
    // peaks after it, while leaving normal levels entirely linear.
    const safety = c.createWaveShaper()
    safety.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = i / 1024 - 1
      const above = Math.abs(x) - 0.46
      return above < 0 ? x : Math.sign(x) * (0.46 + 0.35 * Math.tanh(above / 0.35))
    })
    this.scene
      .connect(depth)
      .connect(master)
      .connect(rumbleCut)
      .connect(compressor)
      .connect(safety)
      .connect(c.destination)

    // Most of the rush lives below 500 Hz. Two gentle shelves keep the
    // direction cues in the upper mids without a constant bright hiss.
    const wind = c.createBiquadFilter()
    wind.type = 'highshelf'
    wind.frequency.value = 310
    wind.gain.value = -6.5
    const veil = c.createBiquadFilter()
    veil.type = 'highshelf'
    veil.frequency.value = 1390
    veil.gain.value = -7.5
    wind.connect(veil).connect(this.bus.wind)
    const layer = (pan, rate, resonance = 0, destination = wind, moving = false) => {
      const s = c.createBufferSource()
      s.buffer = noise
      s.loop = true
      s.playbackRate.value = rate
      const filter = c.createBiquadFilter()
      filter.type = resonance ? 'bandpass' : 'lowpass'
      filter.Q.value = resonance || -2
      const gain = c.createGain()
      gain.gain.value = 0
      s.connect(filter).connect(gain)
      const position = moving && c.createStereoPanner?.()
      if (position) gain.connect(position).connect(destination)
      else this.route(c, gain, pan, destination)
      s.start(0, Math.random() * noise.duration)
      return { filter, gain, position }
    }
    this.air = [layer(-0.88, 0.73), layer(0.88, 0.85)]
    this.wash = layer(0, 0.64)
    this.spin = [layer(-0.96, 0.94, 0.81), layer(0.96, 0.79, 0.81)]

    // Running water, high and close, and the low roar of a fall.
    this.water = [layer(0, 0.52, 0, this.bus.water, true), layer(0, 0.94, 0.7, this.bus.water, true)]
    this.fire = layer(0, 0.57, 0, this.bus.fire, true)
    this.railBed = layer(0, 0.78, 0, this.bus.train, true)

    // The hollow note of moving air in a tunnel of ice.
    this.cave = [layer(-0.3, 0.41, 5.5, this.bus.cave), layer(0.3, 0.63, 7, this.bus.cave)]

    // A board on snow: the soft rush under it, the bite of its edge, steel on steel.
    this.board = [layer(0, 0.8, 0, this.bus.snow), layer(0, 1.15, 0.6, this.bus.snow), layer(0, 1.4, 3.2, this.bus.grind)]

    // Two loose edges beat at different rates. Offset their slower motions
    // too, so the suit doesn't sound like a motor held at one speed.
    this.sleeve = c.createGain()
    this.sail = c.createGain()
    this.sleeve.connect(this.bus.suit)
    this.sail.connect(this.bus.canopy)
    this.sail.gain.value = 0
    this.fabric = [-1, 1].map((side) => {
      const out = c.createGain()
      out.connect(this.sleeve)
      out.connect(this.sail)
      const cloth = layer(side * 0.59, 1 + side * 0.065, 1.18, out)
      const flutter = c.createOscillator()
      const tremolo = c.createGain()
      tremolo.gain.value = 0.49
      flutter.frequency.value = 15
      flutter.connect(tremolo).connect(out.gain)
      flutter.start()
      return { ...cloth, flutter }
    })
  }

  preparePreview() {
    return loading ??= import('./audition.js').then(m => { Audition = m.Audition })
      .catch(e => { loading = null; throw e })
  }

  preview(id) {
    if (!this.enabled || !this.volume || !Object.hasOwn(this.mix, id) || !this.mix[id] || globalThis.document?.hidden)
      return this.stopPreview()
    if (this.ctx?.state !== 'running') this.start()
    if (!this.ctx || this.ctx.state === 'closed') return
    if (!Audition) {
      const pending = this.pendingPreview = { id }
      this.preparePreview().then(() => {
        if (pending === this.pendingPreview) this.preview(id)
      }).catch(() => this.stopPreview())
      return
    }
    if (this.audition?.id === id) return this.audition.extend()
    this.stopPreview()
    this.audition = new Audition(this, id)
    this.balance()
    this.onPreviewChange?.(id)
    this.audition.start()
  }

  stopPreview() {
    this.pendingPreview = null
    if (!this.audition) return
    this.audition.stop()
    this.audition = null
    this.balance()
    this.onPreviewChange?.(null)
  }

  route(c, node, pan, destination = this.master) {
    if (this.sampling) destination = this.sampling.gain
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner()
      p.pan.value = pan
      node.connect(p).connect(destination)
    } else node.connect(destination)
  }

  // Only pool idle processing nodes. Sources are one-shot, and a nearby
  // impact or grind must always be able to start even if every voice is busy.
  processor(src, group, pan, filtered) {
    const c = this.ctx, pool = this.processors
    const chain = pool.pop() ?? { gain: c.createGain() }
    const { gain } = chain
    if (filtered) {
      chain.filter ??= c.createBiquadFilter()
      src.connect(chain.filter).connect(gain)
    } else src.connect(gain)
    const out = this.sampling?.gain ?? this.bus[group]
    if (pan && c.createStereoPanner) {
      chain.position ??= c.createStereoPanner()
      chain.position.pan.value = pan
      gain.connect(chain.position).connect(out)
    } else gain.connect(out)
    this.track(src, group, chain)
    return chain
  }

  // A short, filtered noise burst or a low resonant body tone.
  burst(volume, length, from, to, delay = 0, pan = 0, tone = false, attack = 0.008) {
    const c = this.ctx
    if (!c || !this.enabled || !this.volume || !this.mix[this.group] || volume <= 0 || globalThis.document?.hidden) return
    const t = c.currentTime + delay
    const src = tone ? c.createOscillator() : c.createBufferSource()
    const { gain, filter } = this.processor(src, this.group, pan, !tone)
    let pitch
    if (tone) {
      pitch = src.frequency
    } else {
      pitch = filter.frequency
      filter.Q.value = -2
      src.buffer = this.noise
      src.loop = true
    }
    pitch.setValueAtTime(from, t)
    pitch.exponentialRampToValueAtTime(to, t + length)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + Math.min(attack, length * 0.5))
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
    gain.gain.linearRampToValueAtTime(0, t + length + 0.008)
    if (tone) src.start(t)
    else src.start(t, Math.random() * this.noise.duration)
    src.stop(t + length + 0.01)
  }

  track(src, group, chain) {
    const sample = this.sampling, hits = sample?.hits ?? this.hits
    const pool = this.processors
    this.groupOf.set(src, group)
    hits.add(src)
    src.onended = () => {
      src.onended = null
      hits.delete(src)
      if (chain && src.disconnect) {
        const { gain, position, filter } = chain
        src.disconnect()
        gain.disconnect()
        filter?.disconnect()
        position?.disconnect()
        // Muting can end a source before its scheduled ramps finish.
        gain.gain.cancelScheduledValues(0)
        gain.gain.value = 0
        filter?.frequency.cancelScheduledValues(0)
        if (pool.length < 24) pool.push(chain)
      }
      if (sample && !hits.size && sample === this.audition) sample.extend()
    }
  }

  pulse(vol = 1, len = 0.17, freq = 340) {
    this.burst(0.82 * vol, len, freq * vary(), 100, 0, 0, false, 0.026)
  }

  balloonHit({ kind, speed }) {
    if (kind === 'fabric') {
      const force = 0.42 + 0.65 * unit(speed / 57)
      this.withChannel('impact', () => {
        this.pulse(force, 0.47, 215)
        this.cue('flap', force)
      })
    } else this.event('impact', 0.78)
  }

  boot(weight) {
    this.withChannel('boots', () => {
      this.foot *= -1
      footstep(this, this.material, weight, this.foot, this.speed)
    })
  }

  // A pressure wash peaks just behind the pilot. It is deliberately
  // softer and broader than a direct contact with a twig.
  wake(speed, depth, side) {
    if (this.ctx?.state !== 'running') return
    this.withChannel('trees', () => {
      const v = unit(speed / 65), level = (0.19 + v * 0.46) * Math.sqrt(depth)
      const span = 0.64 - 0.28 * v, pan = 0.82 * side
      this.recordings.hit('fir', level * 1.35, pan, 0.82 + v * 0.41, 0, 1 + Math.random() * 5, span)
      this.burst(0.71 * level, span, 920 + 1480 * v, 145, 0.01, pan, false, span * 0.28)
      this.burst(0.28 * level, span * 0.88, 3900, 580, span * 0.18, pan * 0.52, false, 0.06)
    })
  }

  // Needles sliding over fabric, with a few separate twigs flicking free.
  // A fast pass is brighter, louder and shorter, on the side that touched.
  brush(speed, depth, side) {
    this.withChannel('trees', () => this.rustle(speed, depth, side))
  }

  rustle(speed, depth, side) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return
    const v = unit(speed / 54) ** 0.65, pan = 0.79 * side
    const strength = (0.15 + 0.47 * v) * (0.69 + 0.31 * depth)
    const length = 0.44 - 0.25 * v
    this.recordings.hit('fir', strength, pan, 1 + v * 0.35, 0, Math.random() * 5, length + 0.13)
    this.burst(strength * 0.79, length, 1450 + 4660 * v, 390, 0, pan, false, length * 0.15)
    for (let i = 0; i < 4; i++) {
      this.burst(strength * 0.41 * vary(0.36), length * 0.29, (3700 + 4140 * v) * vary(0.22),
        880 * vary(), length * (0.08 + 0.14 * i) * vary(), pan * vary(), false, 0.002)
    }
  }

  event(kind, strength = 1, pan = 0, rate = 1) {
    this.withChannel(groups[kind], () => this.cue(kind, strength, pan, rate))
  }

  cue(kind, strength, pan = 0, rate = 1) {
    const s = Math.min(1.5, strength) * vary(0.06)
    const pitch = vary()
    if (kind === 'jump') {
      this.step = null
      this.boot(s)
      // Loading the trailing foot, then drawing the sleeves into the airflow.
      this.burst(0.32 * s, 0.39, 1130 * pitch, 172, 0.035, -0.12, false, 0.049)
      for (const side of [-1, 1]) {
        this.burst(
          0.21 * s,
          1.04,
          215 * vary(),
          1670 * pitch,
          0.057 * vary(),
          side * 0.65,
          false,
          0.37,
        )
        this.burst(0.082 * s, 0.31, 2180 * vary(), 245, 0.68 * vary(), side * 0.7, false, 0.04)
      }
    } else if (kind === 'hop') {
      this.step = null
      this.boot(s)
      this.burst(0.16 * s, 0.34, 700 * pitch, 260, 0.02, 0.1, false, 0.06)
    } else if (kind === 'flip') {
      // Sleeves and legs whipping round, once over the head and once below.
      for (const at of [0.03, 0.31]) this.burst(0.2 * s, 0.3, 620 * vary(), 1900 * pitch, at, at < 0.1 ? 0.25 : -0.25, false, 0.12)
    } else if (kind === 'roll') {
      this.burst(0.36 * s, 0.24, 430 * pitch, 95, 0.06, -0.15, false, 0.02)
      this.burst(0.2 * s, 0.6, 1500 * pitch, 300, 0.08, 0.1, false, 0.12)
      this.burst(0.1 * s, 0.5, 3000 * vary(), 640, 0.16, 0.2, false, 0.1)
      this.burst(0.3 * s, 0.18, 380 * pitch, 90, 0.52, 0.1, false, 0.014)
    } else if (kind === 'step') {
      this.step = null
      this.boot(0.8 * s)
    } else if (kind === 'rollers') {
      // Eight rollers under the grip, one after another.
      for (let i = 0; i < 8; i++) this.burst(0.12 * s, 0.09, 210 * vary(), 80, i * 0.075, i % 2 ? 0.2 : -0.2, false, 0.004)
      this.burst(0.05 * s, 0.7, 62, 55, 0, 0, true, 0.05)
    } else if (kind === 'doors') {
      this.burst(0.09 * s, 0.35, 880, 878, 0, 0, true, 0.01)
      this.burst(0.09 * s, 0.4, 660, 658, 0.2, 0, true, 0.01)
      this.burst(0.2 * s, 0.9, 700 * pitch, 240, 0.35, -0.2, false, 0.2)
    } else if (kind === 'open' || kind === 'shut') {
      const closing = kind === 'shut', at = closing ? 0.45 : 0
      const latch = this.recordings.hit('latch', 0.83 * s, pan, pitch, closing ? 0.53 : 0)
      const strike = closing && this.recordings.hit('door', 0.79 * s, pan, pitch, 0.41)
      // The leaf takes roughly half a second to swing to its stop.
      if (!latch) this.burst(0.26 * s, 0.074, 2600 * pitch, 780, at, pan, false, 0.002)
      this.burst(0.17 * s, 0.45, 680 * pitch, 180, 0.06, pan, false, 0.13)
      for (const harmonic of [1, 2.04, 3.09]) {
        const hinge = 145 * pitch * harmonic
        this.burst(0.017 * s / harmonic, 0.39, hinge, hinge * (closing ? 0.71 : 1.37), 0.075, pan, true, 0.12)
      }
      this.burst((closing && !strike ? 0.51 : 0.22) * s, 0.24, 320 * pitch, 72, closing ? 0.48 : 0.51, pan)
      if (closing) this.burst(0.049 * s, 0.24, 94 * pitch, 52, 0.48, pan, true)
    } else if (kind === 'crack') {
      const side = pan + Math.random() * 0.46 - 0.23
      this.burst(0.138 * s, 0.032 + 0.065 * Math.random(), 1800 + 3200 * Math.random(), 680, 0, side, false, 0.0015)
      if (Math.random() < 0.18) this.burst(0.19 * s, 0.23, 485 * pitch, 122, 0.012, side, false, 0.01)
    } else if (kind === 'chuff') {
      this.burst(0.57 * s, 0.31, 680 * pitch, 160, 0, pan, false, 0.021)
      this.burst(0.21 * s, 0.22, 2200 * pitch, 600, 0.01, pan, false, 0.036)
      this.burst(0.063 * s, 0.19, 82 * pitch, 48, 0, pan, true, 0.018)
      this.burst(0.1 * s, 0.096, 1670, 630, 0.126, pan * 0.9, false, 0.003)
    } else if (kind === 'whistle') {
      if (this.recordings.hit('whistle', 0.54 * s, pan, rate, 0, 0, undefined, 1250 + 6500 * s)) return
      // A breathy three-chime steam whistle if the recording isn't ready.
      for (const [at, length] of [[0, 1.7], [2.03, 1.05]]) {
        for (const f of [311, 392, 466]) this.burst(0.044 * s, length, f * 0.94, f * rate, at, pan, true, 0.16)
        this.burst(0.085 * s, length, 2850, 1400, at, pan, false, 0.12)
      }
    } else if (kind === 'burner') {
      this.burst(0.42 * s, 0.75, 460 * pitch, 300, 0, 0, false, 0.12)
      this.burst(0.12 * s, 0.7, 1900 * pitch, 1300, 0, 0, false, 0.12)
    } else if (kind === 'drip') {
      // One drop into a puddle, and the walls answering.
      const f = 1100 + 900 * Math.random(),
        side = Math.random() * 1.6 - 0.8
      for (const [at, k] of [[0, 1], [0.13, 0.4], [0.29, 0.2]]) this.burst(0.05 * s * k, 0.09, f, f * 1.5, at, side * (1 - at), true, 0.003)
    } else if (kind === 'pop') {
      // The tail snaps off the snow.
      this.burst(0.3 * s, 0.09, 1500 * pitch, 380, 0, 0, false, 0.003)
      this.burst(0.2 * s, 0.3, 2600 * pitch, 900, 0.02, 0.1, false, 0.05)
    } else if (kind === 'stomp') {
      this.burst(0.5 * s, 0.22, 420 * pitch, 90, 0, 0, false, 0.006)
      this.burst(0.26 * s, 0.45, 1900 * pitch, 420, 0.02, 0, false, 0.03)
    } else if (kind === 'clank') {
      // Edges meet steel.
      for (const [f, l, k] of [[1240, 0.4, 0.07], [2110, 0.28, 0.05], [3370, 0.18, 0.035]]) this.burst(k * s, l, f * pitch, f * pitch * 0.995, 0, 0, true, 0.002)
      this.burst(0.3 * s, 0.1, 2400 * pitch, 700, 0, 0, false, 0.002)
    } else if (kind === 'strap') {
      // The ratchets of two bindings.
      for (let i = 0; i < 10; i++) this.burst(0.09 * s, 0.03, 3200 * vary(), 1500, i * 0.045 + (i > 4 ? 0.22 : 0), i > 4 ? 0.2 : -0.2, false, 0.001)
    } else if (kind === 'clip') {
      // A boot into a ski: the toe, then the heel snaps down. Twice.
      for (const at of [0, 0.36]) {
        this.burst(0.07 * s, 0.03, 2100 * vary(), 900, at, at ? 0.2 : -0.2, false, 0.001)
        this.burst(0.17 * s, 0.05, 1500 * vary(), 320, at + 0.12, at ? 0.2 : -0.2, false, 0.001)
        this.burst(0.05 * s, 0.09, 3900 * vary(), 2600, at + 0.125, at ? 0.2 : -0.2, true, 0.001)
      }
    } else if (kind === 'shove') {
      // A foot, or an edge, that drags back through the snow.
      this.burst(0.2 * s, 0.34, 620 * pitch, 1500, 0.02, 0.1, false, 0.07)
      this.burst(0.12 * s, 0.2, 260 * pitch, 140, 0, 0.1, false, 0.02)
    } else if (kind === 'pole') {
      // The tip goes through the crust, and the basket stops it.
      this.burst(0.09 * s, 0.035, 3300 * pitch, 1500, 0, 0.2, false, 0.001)
      this.burst(0.1 * s, 0.09, 820 * pitch, 300, 0.012, 0.2, false, 0.004)
    } else if (kind === 'gate') {
      // Two bright notes and air rushing past the ring.
      this.burst(0.2 * s, 0.5, 660, 655, 0, 0, true, 0.006)
      this.burst(0.2 * s, 0.75, 990, 985, 0.09, 0, true, 0.006)
      this.burst(0.1 * s, 0.6, 1980, 1970, 0.09, 0.2, true, 0.004)
      this.burst(0.22 * s, 0.5, 900 * pitch, 2600, 0, 0, false, 0.09)
    } else if (kind === 'land') {
      this.step = null
      this.boot(1.25 * s)
      this.burst(0.34 * s, 0.17, 430 * pitch, 90, 0.045, 0.14, false, 0.008)
    } else if (kind === 'deploy') {
      // Handle, pin, pilot chute and taut lines, followed by the main
      // canopy filling over the same 1.8 seconds as the flight model.
      this.burst(0.24 * s, 0.094, 4280, 880, 0, 0.43, false, 0.002)
      this.burst(0.036 * s, 0.105, 2150 * pitch, 1900, 0.026, 0.48, true, 0.002)
      this.burst(0.44 * s, 0.38, 1480, 4890, 0.043, 0.36, false, 0.09)
      this.recordings.hit('lines', 0.81 * s, 0.03, 0.92 * pitch, 0.27)
      for (const side of [-1, 1]) {
        this.burst(0.27 * s, 0.46, 3520 * pitch, 990, 0.27 + side * 0.031, side * 0.67, false, 0.086)
        this.burst(0.52 * s, 1.2, 1120 * pitch, 166, 0.47, side * 0.64, false, 0.29)
        this.burst(0.18 * s, 0.88, 1450, 310, 1.04 + side * 0.09, side * 0.88, false, 0.115)
      }
      this.burst(0.12 * s, 0.56, 101 * pitch, 42, 0.68, 0, true, 0.064)
    } else if (kind === 'impact') {
      this.burst(0.73 * s, 0.32, 665 * pitch, 135)
      this.burst(0.105 * s, 0.23, 125 * pitch, 46, 0, 0, true)
      this.burst(0.14 * s, 0.44, 2450 * pitch, 430, 0.02, Math.random() - 0.5)
    } else if (kind === 'flop') {
      // Flat on the chest: one dull slap, air leaving the lungs, then a skid.
      this.burst(0.82 * s, 0.26, 520 * pitch, 92, 0, 0, false, 0.008)
      this.burst(0.2 * s, 0.3, 96 * pitch, 38, 0, 0, true, 0.008)
      this.burst(0.2 * s, 0.42, 940 * pitch, 240, 0.05, 0.1, false, 0.05)
      this.burst(0.17 * s, 0.85, 2600 * pitch, 380, 0.08, -0.15, false, 0.12)
    } else if (kind === 'touchdown') {
      // Two boots, then the sail sighing down behind the last steps.
      this.boot(1.2 * s)
      this.burst(0.4 * s, 0.2, 480 * pitch, 96, 0.075, 0.12, false, 0.01)
      this.burst(0.3, 1.25, 1250 * pitch, 190, 0.5, 0, false, 0.42)
      this.burst(0.16, 0.8, 2900 * vary(), 520, 1.0, -0.3, false, 0.2)
    } else if (kind === 'haul') {
      // One armful of nylon and lines over grass.
      const side = (this.foot *= -1)
      this.burst(0.2 * s, 0.42, 1500 * pitch, 520, 0, side * 0.3, false, 0.13)
      this.burst(0.085 * s, 0.34, 4200 * vary(), 1300, 0.05, side * 0.4, false, 0.1)
    } else if (kind === 'bundle') {
      this.burst(0.27 * s, 0.6, 1150 * pitch, 330, 0, 0.2, false, 0.2)
      this.burst(0.12 * s, 0.5, 3600 * vary(), 900, 0.12, 0.1, false, 0.16)
    } else if (kind === 'flap') {
      this.burst(0.3 * s, 0.13, 760 * pitch, 190, 0, 0.1)
      this.burst(0.17 * s, 0.09, 3900 * vary(), 1500, 0.16, 0.1, false, 0.006)
    } else if (kind === 'splash') {
      this.burst(0.79 * s, 0.88, 1480 * pitch, 150, 0, 0, false, 0.038)
      for (const side of [-1, 1]) {
        this.burst(0.25 * s, 1.65, 4520 * vary(), 470, 0.04, 0.8 * side, false, 0.14)
      }
      this.burst(0.083 * s, 0.47, 180 * pitch, 57, 0.015, 0, true)
    }
  }

  update(speed, walk, active, dt, params = {}) {
    const c = this.ctx
    if (!c) return
    if (globalThis.document?.hidden) {
      active = false
      this.stopPreview()
    }
    if (this.audition && !params.menu) this.stopPreview()
    if (this.active !== active) {
      this.active = active
      this.output()
    }
    if (!this.on || c.state !== 'running') return
    const { material, snow = 0, cycle = null, board, underwater, chute = 0 } = params
    this.speed = speed
    this.material = material ?? (snow > 0.5 ? 'snow' : 'rock')
    const t = c.currentTime
    this.recordings.trim(t)
    const mod = (param, value, lag = 0.07) => target(param, value, t, lag)
    mod(this.depth.frequency, underwater ? 395 : Math.min(c.sampleRate * 0.45, 17000), 0.045)
    mod(this.sleeve.gain, 1 - chute)
    mod(this.sail.gain, chute)
    airflow(this, speed, params)
    this.ambience.update(this, speed, dt, params)
    bikeSound(this, params.bike)

    // Steel chatter follows the rail. On snow the two skis scrape more
    // brightly, with a soft varying swish as loose powder covers the edges.
    const [hiss, edge, bar] = this.board
    const v = board ? unit(board.speed / 22) : 0
    const bite = board ? board.scrape * unit(board.speed / 9) : 0
    const loose = board?.loose ?? 0
    const grains = 1 + 0.075 * Math.sin(t * 8.9) + 0.055 * Math.sin(t * 14.6 + Math.sin(t * 5))
    mod(hiss.filter.frequency, 410 + 940 * v - 240 * loose + (board?.ski ? 230 : 0))
    mod(hiss.gain.gain, board && !board.rail ? v * 0.47 * (0.76 + 0.48 * loose) * grains : 0)
    mod(edge.filter.frequency, 900 + 1500 * v - 700 * loose + (board?.hard ? 700 : 0), 0.05)
    mod(edge.gain.gain, board && !board.rail ? bite * (0.5 - 0.24 * loose) * (board.hard ? 1.21 : 1) : 0, 0.04)
    if (board?.rail) mod(bar.filter.frequency, (1380 + 870 * v + 170 * Math.abs(board.pressure ?? 0)) * grains, 0.034)
    mod(bar.gain.gain, board?.rail ? (0.14 + 0.26 * v) * grains : 0, 0.025)

    // Preload only short, latency-sensitive one-shots for this mode.
    if (params.spread || params.replay) this.recordings.load('lines')
    if (cycle != null) {
      this.recordings.load('latch')
      this.recordings.load('door')
    }
    const step = cycle === null ? null : Math.floor(cycle * 2)
    if (step !== null && this.step !== null && step !== this.step && walk > 0.05) {
      const splash = material === 'water' ? .48 * unit((params.wetDepth ?? 0) / .5) : 0
      this.boot(walk * (0.72 + 0.5 * unit(Math.abs(speed) / 7.6) + splash))
    }
    this.step = step
  }
}
