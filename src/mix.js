// Channel IDs are persistent. Adding a new channel leaves previous choices intact.
export const channels = [
  ['music', 'Menu music'], ['wind', 'Wind'], ['suit', 'Wingsuit'], ['canopy', 'Ripcord & canopy'],
  ['trees', 'Trees'], ['birds', 'Birds'], ['water', 'Rivers & falls'], ['cave', 'Ice caves'],
  ['boots', 'Footsteps'], ['snow', 'Skis & snowboard'], ['grind', 'Grinds'],
  ['doors', 'House doors'], ['fire', 'Fireplaces'], ['train', 'Train'], ['whistle', 'Steam whistle'],
  ['lifts', 'Lifts & balloons'], ['impact', 'Impacts & splashes'], ['cues', 'Trick & race cues'],
]
const key = 'fall-line.audio'

export class Mixer {
  constructor() {
    let saved
    try { saved = JSON.parse(localStorage.getItem(key)) } catch { /* Private browsing */ }
    this.mix = Object.fromEntries(channels.map(([id]) => [id, saved?.mix?.[id] !== false]))
    this._enabled = saved?.enabled !== false
    this._volume = Number.isFinite(saved?.volume) ? Math.max(0, Math.min(1, saved.volume)) : 1
    this.group = 'cues'
  }

  persist() {
    const { enabled, volume, mix } = this
    try { localStorage.setItem(key, JSON.stringify({ enabled, volume, mix })) } catch { /* Keep it for this session */ }
    this.onStateChange?.()
  }

  get enabled() { return this._enabled }
  set enabled(value) {
    this._enabled = !!value
    this.output()
    this.persist()
  }

  get volume() { return this._volume }
  set volume(value) {
    if (!Number.isFinite(value)) return
    this._volume = Math.max(0, Math.min(1, value))
    this.output()
    this.persist()
  }

  setChannel(id, value) {
    if (!Object.hasOwn(this.mix, id)) return
    this.mix[id] = !!value
    if (this.ctx) {
      this.bus[id].gain.setTargetAtTime(value ? 1 : 0, this.ctx.currentTime, 0.016)
      if (!value) this.stopHits(id)
    }
    this.persist()
  }

  connectChannels(c, master) {
    this.bus = {}
    this.groupOf = new WeakMap()
    for (const [id] of channels) {
      const gain = this.bus[id] = c.createGain()
      gain.gain.value = this.mix[id] ? 1 : 0
      if (id === 'whistle' && c.createStereoPanner) {
        this.whistlePan = c.createStereoPanner()
        gain.connect(this.whistlePan).connect(master)
      } else gain.connect(master)
    }
  }

  stopHits(id) {
    for (const source of this.hits) {
      if (id && this.groupOf.get(source) !== id) continue
      source.stop(this.ctx.currentTime + 0.08)
      this.hits.delete(source)
    }
  }

  output() {
    if (!this.ctx) return
    const on = this.active && this.enabled && this.volume > 0
    this.master.gain.setTargetAtTime(on ? this.volume ** 1.65 : 0, this.ctx.currentTime, on ? 0.037 : 0.012)
    if (!on) {
      this.step = null
      this.stopHits()
      this.recordings?.silence()
    }
    this.on = !!on
  }

  // All components of a cue go to the same fader. Nested sounds like a
  // touchdown's footsteps can still go to their own fader.
  withChannel(id, play) {
    if (!this.enabled || !this.volume || !this.mix[id] || !this.ctx) return
    const previous = this.group
    this.group = id
    try { play() } finally { this.group = previous }
  }
}
