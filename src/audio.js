// Web Audio only. The filtered air stream follows true 3D speed.
export class Sound {
  enabled = true
  start() {
    if (!window.AudioContext) return
    if (this.ctx) {
      this.ctx.resume().catch(() => {})
      return
    }
    const c = (this.ctx = new AudioContext())
    const noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)
    const ch = noise.getChannelData(0)
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1
    this.noise = noise
    const air = c.createBufferSource()
    air.buffer = noise
    air.loop = true
    const lp = (this.lp = c.createBiquadFilter())
    lp.frequency.value = 290
    const gain = (this.wind = c.createGain())
    gain.gain.value = 0
    const bus = (this.master = c.createGain())
    bus.gain.value = this.enabled ? 1 : 0
    bus.connect(c.destination)
    air.connect(lp).connect(gain).connect(bus)
    air.start()
  }
  pulse(vol = 1, len = 0.17, freq = 340) {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime,
      n = c.createBufferSource(),
      lp = c.createBiquadFilter(),
      g = c.createGain()
    n.buffer = this.noise
    g.gain.setValueAtTime(0.001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.001, t + len)
    lp.frequency.setValueAtTime(freq, t)
    lp.frequency.exponentialRampToValueAtTime(100, t + len)
    n.connect(lp).connect(g).connect(this.master)
    n.start(t)
    n.stop(t + len)
  }
  update(speed, walk, active, dt) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.master.gain.setTargetAtTime(this.enabled && active ? 1 : 0, t, 0.06)
    this.lp.frequency.setTargetAtTime(285 + speed * 20, t, 0.12)
    this.wind.gain.setTargetAtTime(0.09 + Math.min(0.74, speed * 0.012), t, 0.16)
    this.step = (this.step || 0) + dt * Math.min(1, walk * 1.5)
    if (this.step > 0.3) {
      this.step = 0
      this.pulse(0.62, 0.23, 845)
    }
  }
}
