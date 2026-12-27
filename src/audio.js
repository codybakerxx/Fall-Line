// A small stereo wind tunnel. Continuous layers sample the same noise at
// unrelated offsets and rates. Only discrete contacts spawn new sources.
const unit = (x) => Math.max(0, Math.min(1, x))
const vary = (amount = 0.1) => 1 + (Math.random() * 2 - 1) * amount

export class Sound {
  enabled = true
  step = null
  foot = 1

  // Called inside a user gesture, including the sound button on iOS.
  start() {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!Context || !this.enabled) return
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        const c = new Context()
        this.build(c)
        this.ctx = c
      }
      if (this.ctx.state !== 'running') this.ctx.resume()?.catch(() => {})
    } catch {
      // An unavailable audio device must not prevent a jump.
    }
  }

  build(c) {
    this.on = false
    this.hits = new Set()
    const noise = (this.noise = c.createBuffer(1, Math.floor(c.sampleRate * 5.29), c.sampleRate))
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

    const master = (this.master = c.createGain())
    master.gain.value = 0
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
    master
      .connect(depth)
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
    wind.connect(veil).connect(master)
    const layer = (pan, rate, resonance = 0, destination = wind) => {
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
      this.route(c, gain, pan, destination)
      s.start(0, Math.random() * noise.duration)
      return { filter, gain }
    }
    this.air = [layer(-0.88, 0.73), layer(0.88, 0.85)]
    this.wash = layer(0, 0.64)
    this.spin = [layer(-0.96, 0.94, 0.81), layer(0.96, 0.79, 0.81)]

    // Running water, high and close, and the low roar of a fall.
    this.water = [layer(-0.45, 0.52, 0, master), layer(0.45, 0.94, 0.7, master)]

    // The hollow note of moving air in a tunnel of ice.
    this.cave = [layer(-0.3, 0.41, 5.5, master), layer(0.3, 0.63, 7, master)]

    // A board on snow: the soft rush under it, the bite of its edge, steel on steel.
    this.board = [layer(0, 0.8, 0, master), layer(0, 1.15, 0.6, master), layer(0, 1.4, 3.2, master)]

    // Two loose edges beat at different rates. Offset their slower motions
    // too, so the suit doesn't sound like a motor held at one speed.
    this.fabric = [-1, 1].map((side) => {
      const out = c.createGain()
      out.connect(master)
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

  route(c, node, pan, destination = this.master) {
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner()
      p.pan.value = pan
      node.connect(p).connect(destination)
    } else node.connect(destination)
  }

  // A short, filtered noise burst or a low resonant body tone.
  burst(volume, length, from, to, delay = 0, pan = 0, tone = false, attack = 0.008) {
    const c = this.ctx
    if (!c || !this.enabled || volume <= 0) return
    const t = c.currentTime + delay
    const gain = c.createGain()
    const src = tone ? c.createOscillator() : c.createBufferSource()
    let pitch
    if (tone) {
      pitch = src.frequency
      src.connect(gain)
    } else {
      const filter = c.createBiquadFilter()
      pitch = filter.frequency
      filter.Q.value = -2
      src.buffer = this.noise
      src.loop = true
      src.connect(filter).connect(gain)
    }
    pitch.setValueAtTime(from, t)
    pitch.exponentialRampToValueAtTime(to, t + length)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + Math.min(attack, length * 0.5))
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
    gain.gain.linearRampToValueAtTime(0, t + length + 0.008)
    this.route(c, gain, pan)
    const hits = this.hits
    hits.add(src)
    src.onended = () => hits.delete(src)
    if (tone) src.start(t)
    else src.start(t, Math.random() * this.noise.duration)
    src.stop(t + length + 0.01)
  }

  pulse(vol = 1, len = 0.17, freq = 340) {
    this.burst(0.82 * vol, len, freq * vary(), 100, 0, 0, false, 0.026)
  }

  balloonHit({ kind, speed }) {
    if (kind === 'fabric') {
      const force = 0.42 + 0.65 * unit(speed / 57)
      this.pulse(force, 0.47, 215)
      this.event('flap', force)
    } else this.event('impact', 0.78)
  }

  boot(weight) {
    const side = (this.foot *= -1) * vary()
    const force = weight * vary(0.14)
    const pitch = vary(0.15)
    if (this.snow > 0.5) {
      // Cold snow packs down under the sole: a low crump, then it creaks.
      this.burst(0.34 * force, 0.2 * vary(), 520 * pitch, 130, 0, side * 0.29)
      for (let i = 0; i < 6; i++) this.burst(0.085 * force * vary(0.4), 0.045 * vary(), 1500 * vary(0.3), 620, 0.012 + i * 0.024 * vary(0.3), side * 0.4, false, 0.003)
      this.burst(0.02 * force, 0.12, 640 * pitch, 890 * pitch, 0.05, side * 0.3, true, 0.03)
      return
    }
    // Rubber heel, outsole flex and two quiet pieces of grit sliding clear.
    this.burst(0.46 * force, 0.23 * vary(), 420 * pitch, 104, 0, side * 0.29)
    this.burst(0.047 * force, 0.17, 118 * pitch, 57, 0, side * 0.17, true, 0.014)
    this.burst(0.098 * force, 0.22 * vary(), 2080 * vary(), 490, 0.032 * vary(), side * 0.41)
    for (const delay of [0.063, 0.094]) {
      this.burst(
        0.05 * force * vary(0.5),
        0.076 * vary(),
        3180 * vary(0.26),
        740,
        delay * vary(0.28),
        side * 0.5,
      )
    }
  }

  // Needles sliding over fabric, with a few separate twigs flicking free.
  // A fast pass is brighter, louder and shorter, on the side that touched.
  brush(speed, depth, side) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return
    const v = unit(speed / 54) ** 0.65, pan = 0.79 * side
    const strength = (0.15 + 0.47 * v) * (0.69 + 0.31 * depth)
    const length = 0.44 - 0.25 * v
    this.burst(strength, length, 1450 + 5100 * v, 390, 0, pan, false, length * 0.12)
    for (let i = 0; i < 4; i++) {
      this.burst(strength * 0.53 * vary(0.36), length * 0.29, (3700 + 4500 * v) * vary(0.22),
        880 * vary(), length * (0.08 + 0.14 * i) * vary(), pan * vary(), false, 0.002)
    }
  }

  event(kind, strength = 1) {
    if (!this.ctx || !this.enabled) return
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
      // Latch, a hinge that wants oil, and the leaf in its frame.
      const shut = kind === 'shut'
      this.burst(0.3 * s, 0.07, 2300 * pitch, 900, shut ? 0.52 : 0, 0.15, false, 0.003)
      this.burst(0.16 * s, 0.06, 1500 * pitch, 700, shut ? 0.56 : 0.07, 0.15, false, 0.003)
      for (let i = 0; i < 5; i++) this.burst(0.028 * s, 0.13, (510 + 60 * i) * vary(0.05), 470 + 55 * i, 0.12 + i * 0.075, 0.1, true, 0.03)
      this.burst(0.42 * s, 0.2, 300 * pitch, 80, shut ? 0.5 : 0.62, 0, false, 0.006)
    } else if (kind === 'crack') {
      // A log settling, or just resin.
      this.burst(0.11 * s, 0.03 + 0.05 * Math.random(), 1700 + 2600 * Math.random(), 700, 0, Math.random() - 0.5, false, 0.0015)
      if (Math.random() < 0.12) this.burst(0.16 * s, 0.2, 420 * pitch, 130, 0.01, Math.random() - 0.5, false, 0.01)
    } else if (kind === 'chuff') {
      // One stroke of the engine: steam thrown up the stack, and the weight of it on the rails.
      this.burst(0.5 * s, 0.24, 780 * pitch, 190, 0, 0, false, 0.02)
      this.burst(0.16 * s, 0.16, 2300 * pitch, 700, 0.01, 0, false, 0.02)
      this.burst(0.2 * s, 0.2, 74, 48, 0, 0, true, 0.02)
    } else if (kind === 'whistle') {
      // Three pipes that slide up to their notes, breath over them, and the mountain answering.
      for (const [at, k, long] of [[0, 1, 1.5], [1.75, 1, 0.5], [1.12, 0.2, 1.5]])
        for (const f of [311, 392, 466]) this.burst(0.052 * s * k, long, f * 0.955, f, at, 0, true, 0.12)
      for (const [at, long] of [[0, 1.5], [1.75, 0.5]]) this.burst(0.06 * s, long, 2600, 1900, at, 0, false, 0.1)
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
      // Bridle, line stretch, then the broader pressure wave from inflation.
      this.burst(0.17 * s, 0.33, 3500 * pitch, 710, 0, -0.35, false, 0.018)
      this.burst(0.36 * s, 0.38, 1800 * vary(), 310, 0.15, 0.38, false, 0.028)
      this.burst(0.79 * s, 1.14, 960 * pitch, 170, 0.36, 0, false, 0.12)
      this.burst(0.11 * s, 0.51, 98 * pitch, 42, 0.41, 0, true, 0.026)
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

  update(
    speed,
    walk,
    active,
    dt,
    {
      bank = 0,
      chute = 0,
      spread = 0,
      near = Infinity,
      underwater = false,
      indoors = 0,
      stuntRate = 0,
      roll = 0,
      loop = 0,
      tuck = 0,
      cycle = null,
      // How loud a fall and a stream are from here, 0 to 1.
      roar = 0,
      brook = 0,
      // Under the ice, and on snow.
      ice = 0,
      snow = 0,
      // On a snowboard: { speed, scrape, loose, rail, hard }.
      board = null,
    } = {},
  ) {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime
    const on = this.enabled && active
    if (this.on !== on) {
      this.on = on
      this.master.gain.setTargetAtTime(on ? 1 : 0, t, on ? 0.046 : 0.015)
      if (!on) {
        this.step = null
        // Don't let an old deployment or splash play after seeking or restarting.
        for (const src of this.hits) src.stop(t + 0.085)
        this.hits.clear()
      }
    }
    if (!on || c.state !== 'running') return
    const air = unit(Math.abs(speed) / 91) ** 0.78
    const carve = unit(Math.abs(bank))
    const proximity = unit(1 - Math.max(0, near) / 45) * air
    const spin = unit(Math.abs(stuntRate) / 6.8) * (spread + 0.88 * chute)
    const sway = Math.sin(roll + loop)
    const lean = bank * 0.21 * (1 - 0.65 * spin) + sway * spin * 0.29
    const gust =
      Math.sin(1.47 * t) * 0.064 + Math.sin(2.31 * t + 0.6) * 0.043 + Math.sin(0.43 * t) * 0.096
    const mod = (param, value, lag = 0.096) => param.setTargetAtTime(value, t, lag)
    mod(this.depth.frequency, underwater ? 395 : Math.min(c.sampleRate * 0.45, 17000), 0.045)
    mod(this.wash.filter.frequency, 155 + 112 * air + 68 * gust)
    mod(this.wash.gain.gain, (0.083 + 0.92 * air + 0.12 * proximity) * (1 + gust) * (1 - 0.72 * indoors))
    this.snow = snow
    this.cave.forEach((tone, i) => {
      mod(tone.filter.frequency, (i ? 318 : 187) * (1 + 0.35 * air + 0.3 * gust), 0.2)
      mod(tone.gain.gain, ice * (0.1 + 0.62 * air) * (1 + gust), 0.18)
    })
    {
      const [hiss, edge, bar] = this.board,
        v = board ? unit(board.speed / 22) : 0,
        bite = board ? board.scrape * unit(board.speed / 9) : 0,
        loose = board?.loose ?? 0
      mod(hiss.filter.frequency, 420 + 900 * v - 180 * loose, 0.06)
      mod(hiss.gain.gain, board && !board.rail ? (0.05 + 0.5 * v) * (0.7 + 0.5 * loose) * (1 + gust) : 0, 0.05)
      mod(edge.filter.frequency, 900 + 1500 * v - 700 * loose + (board?.hard ? 700 : 0), 0.05)
      mod(edge.gain.gain, board && !board.rail ? bite * (0.62 - 0.3 * loose) * (board.hard ? 1.4 : 1) : 0, 0.04)
      mod(bar.filter.frequency, 1500 + 900 * v, 0.04)
      mod(bar.gain.gain, board?.rail ? 0.16 + 0.3 * v : 0, 0.02)
    }
    const [fall, run] = this.water,
      hush = (1 - 0.8 * indoors) * (1 - 0.5 * air)
    mod(fall.filter.frequency, 210 + 520 * roar + 60 * gust, 0.25)
    mod(fall.gain.gain, 0.62 * roar * hush * (1 + 0.5 * gust), 0.25)
    mod(run.filter.frequency, 1150 + 420 * gust + 240 * Math.sin(t * 1.9), 0.2)
    mod(run.gain.gain, (0.34 * brook + 0.1 * roar) * hush * (1 + gust), 0.25)
    for (let i = 0; i < 2; i++) {
      const side = i * 2 - 1
      const stream = this.air[i]
      const rush = air * (1 - chute * 0.4)
      const eddy = Math.sin(t * (2.7 + 0.8 * side)) * 0.074
      mod(stream.filter.frequency, 485 + rush * 2150 + 650 * proximity + 310 * gust)
      mod(
        stream.gain.gain,
        (0.034 + rush * 0.56 + 0.064 * proximity) * (1 + gust + eddy + side * lean) * (1 - 0.85 * indoors),
        0.096 - 0.052 * spin,
      )
      // Each face of the wing catches the flow in turn. Continuous gain and
      // filter sweeps follow the recorded angle, including slow-motion replays.
      const pressure = 0.5 + 0.5 * sway * side
      const sweep = this.spin[i]
      mod(sweep.filter.frequency, 190 + 275 * air + 685 * pressure + 195 * eddy, 0.042)
      mod(sweep.gain.gain, (0.15 + 0.47 * air) * spin * (0.16 + 0.84 * pressure), 0.047)
      const flap = this.fabric[i]
      const flutter = 1 + 0.23 * Math.sin(t * (6.3 + side)) + gust
      mod(flap.flutter.frequency, (8 + air * 13 + carve * 4 + spin * 5 + side * 1.73) * flutter)
      mod(flap.filter.frequency, 365 + 425 * air + 194 * carve + 105 * eddy)
      mod(
        flap.gain.gain,
        (spread * (1 - 0.62 * tuck) * air * (0.064 + 0.039 * carve + spin * 0.038) + chute * 0.048) *
          flutter,
      )
    }

    // A boot lands every half stride, exactly when the animated foot does.
    const step = cycle === null ? null : Math.floor(cycle * 2)
    if (step !== null && this.step !== null && step !== this.step && walk > 0.05)
      this.boot(walk * (0.72 + 0.5 * unit(Math.abs(speed) / 7.6)))
    this.step = step
  }
}
