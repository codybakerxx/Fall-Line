// All sound is generated in the browser. The looping layers share one mono
// noise buffer, with different offsets and playback speeds for stereo width.
const unit = (x) => Math.max(0, Math.min(1, x))
const vary = () => 0.9 + Math.random() * 0.2

export class Sound {
  enabled = true
  step = 0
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
    const noise = (this.noise = c.createBuffer(1, Math.floor(c.sampleRate * 4.13), c.sampleRate))
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

    const master = (this.master = c.createGain())
    master.gain.value = 0
    const depth = (this.depth = c.createBiquadFilter())
    depth.frequency.value = Math.min(c.sampleRate * 0.45, 17000)
    depth.Q.value = -3
    const rumbleCut = c.createBiquadFilter()
    rumbleCut.type = 'highpass'
    rumbleCut.frequency.value = 36
    rumbleCut.Q.value = -3
    const limiter = c.createDynamicsCompressor()
    limiter.threshold.value = -11
    limiter.knee.value = 8
    limiter.ratio.value = 6
    limiter.attack.value = 0.003
    limiter.release.value = 0.16
    master.connect(depth).connect(rumbleCut).connect(limiter).connect(c.destination)

    const layer = (pan, rate, modulate = false) => {
      const s = c.createBufferSource()
      s.buffer = noise
      s.loop = true
      s.playbackRate.value = rate
      const filter = c.createBiquadFilter()
      filter.type = modulate ? 'bandpass' : 'lowpass'
      filter.Q.value = modulate ? 0.84 : -2
      const gain = c.createGain()
      gain.gain.value = 0
      s.connect(filter).connect(gain)
      const out = modulate ? gain.connect(c.createGain()) : gain
      this.route(c, out, pan)
      s.start(0, Math.random() * noise.duration)
      return { filter, gain, out }
    }
    this.air = [layer(-0.85, 0.83), layer(0.85, 0.92)]
    this.wash = layer(0, 0.74)
    this.fabric = layer(0, 1.09, true)

    // Modulate the fabric in audio time so flutter continues even between frames.
    const tremolo = c.createGain()
    tremolo.gain.value = 0.34
    const flutter = (this.flutter = c.createOscillator())
    flutter.frequency.value = 17
    flutter.connect(tremolo).connect(this.fabric.out.gain)
    flutter.start()
  }

  route(c, node, pan) {
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner()
      p.pan.value = pan
      node.connect(p).connect(this.master)
    } else node.connect(this.master)
  }

  // A short, filtered noise burst or a low resonant body tone. Sources stop
  // automatically and are never retained by the mixer.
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
      src.buffer = this.noise
      src.loop = true
      src.connect(filter).connect(gain)
    }
    pitch.setValueAtTime(from, t)
    pitch.exponentialRampToValueAtTime(to, t + length)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + Math.min(attack, length * 0.5))
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
    this.route(c, gain, pan)
    if (tone) src.start(t)
    else src.start(t, Math.random() * this.noise.duration)
    src.stop(t + length + 0.01)
  }

  pulse(vol = 1, len = 0.17, freq = 340) {
    this.burst(vol, len, freq, 100, 0, 0, false, 0.02)
  }

  event(kind, strength = 1) {
    if (!this.ctx || !this.enabled) return
    const s = Math.min(1.5, strength)
    const pitch = vary()
    if (kind === 'jump') {
      this.burst(0.6 * s, 0.32, 920, 180)
      this.burst(0.23 * s, 0.81, 260, 2250, 0.06, 0.15, false, 0.23)
    } else if (kind === 'deploy') {
      // Bridle, line stretch, then the broader pressure wave from inflation.
      this.burst(0.29 * s, 0.29, 4200, 710, 0, -0.35)
      this.burst(0.55 * s, 0.34, 2100, 310, 0.15, 0.38)
      this.burst(1.4 * s, 1.04, 1250, 170, 0.36, 0, false, 0.08)
      this.burst(0.14 * s, 0.51, 107, 42, 0.41, 0, true, 0.026)
    } else if (kind === 'impact') {
      this.burst(0.94 * s, 0.32, 795 * pitch, 135)
      this.burst(0.18 * s, 0.23, 139 * pitch, 46, 0, 0, true)
      this.burst(0.18 * s, 0.44, 2740 * pitch, 430, 0.02, Math.random() - 0.5)
    } else if (kind === 'splash') {
      this.burst(1.11 * s, 0.88, 1720, 150)
      for (const side of [-1, 1]) {
        this.burst(0.35 * s, 1.65, 5800 * vary(), 470, 0.04, 0.8 * side, false, 0.14)
      }
      this.burst(0.12 * s, 0.47, 190, 57, 0.015, 0, true)
    }
  }

  update(
    speed,
    walk,
    active,
    dt,
    { bank = 0, chute = 0, spread = 0, near = Infinity, underwater = false } = {},
  ) {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime
    const on = this.enabled && active
    if (this.on !== on) {
      this.on = on
      this.master.gain.setTargetAtTime(on ? 1 : 0, t, 0.034)
    }
    if (!on || c.state !== 'running') return
    const air = unit(speed / 60)
    const carve = unit(Math.abs(bank))
    const proximity = unit(1 - Math.max(0, near) / 45) * air
    const gust =
      Math.sin(1.47 * t) * 0.09 + Math.sin(2.31 * t + 0.6) * 0.06 + Math.sin(0.43 * t) * 0.15
    const mod = (param, value, lag = 0.097) => param.setTargetAtTime(value, t, lag)
    mod(this.depth.frequency, underwater ? 440 : Math.min(c.sampleRate * 0.45, 17000), 0.045)
    mod(this.wash.filter.frequency, 180 + 208 * air + 80 * gust)
    mod(this.wash.gain.gain, (0.087 + 0.61 * air + 0.13 * proximity) * (1 + gust))
    for (let i = 0; i < 2; i++) {
      const side = i * 2 - 1
      const stream = this.air[i]
      const rush = air * (1 - chute * 0.38)
      const eddy = Math.sin(t * (2.7 + 0.8 * side)) * 0.057
      mod(stream.filter.frequency, 720 + rush * 2640 + 830 * proximity + 430 * gust)
      mod(
        stream.gain.gain,
        (0.028 + rush * 0.32 + 0.09 * proximity) * (1 + gust + eddy + side * bank * 0.24),
      )
    }
    mod(this.flutter.frequency, 9 + air * 14 + carve * 4 + gust * 14)
    mod(this.fabric.filter.frequency, 550 + 685 * air + 330 * carve)
    mod(this.fabric.gain.gain, (spread * air * (0.114 + 0.095 * carve) + chute * 0.094) * (1 + gust))

    // Half of the animated stride at 10.5 radians/sec, alternating boots.
    this.step += dt * 10.5 * unit(walk * 1.5)
    if (this.step >= Math.PI) {
      this.step %= Math.PI
      this.foot *= -1
      this.burst(0.56 * walk, 0.23, 580 * vary(), 116, 0, this.foot * 0.37)
      this.burst(0.096 * walk, 0.26, 2910 * vary(), 660, 0.032, this.foot * 0.43)
    }
  }
}
