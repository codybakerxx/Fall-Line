// Channel IDs are persistent. Adding a new channel leaves previous choices intact.
export const channels = [
  ['music', 'Menu music'], ['wind', 'Wind'], ['suit', 'Wingsuit'], ['canopy', 'Ripcord & canopy'],
  ['trees', 'Trees'], ['birds', 'Birds'], ['water', 'Rivers & falls'], ['cave', 'Ice caves'],
  ['boots', 'Footsteps'], ['bike', 'Mountain bike'], ['snow', 'Skis & snowboard'], ['grind', 'Grinds'],
  ['doors', 'House doors'], ['fire', 'Fireplaces'], ['train', 'Train'], ['whistle', 'Steam whistle'],
  ['lifts', 'Lifts & balloons'], ['impact', 'Impacts & splashes'], ['cues', 'Trick & race cues'],
]
const key = 'fall-line.audio'
const volume = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1
// Use the same response curve for channel and master faders.
const gainFor = level => level ** 1.65

// Reissuing a target extends a browser's automation timeline even when it
// makes no audible change. Compare to the last *sent* value so slow sweeps
// accumulate correctly. Always send transitions into and out of silence.
const scheduled = new WeakMap()
export function target(param, value, t, lag) {
  const last = scheduled.get(param)
  if (last === value || (last && value && Math.abs(last - value) < Math.max(0.00002, Math.abs(last) * 0.0005))) return
  param.setTargetAtTime(value, t, lag)
  scheduled.set(param, value)
}

export class Mixer {
  constructor() {
    let saved
    try { saved = JSON.parse(localStorage.getItem(key)) } catch { /* Private browsing */ }
    // Old saves only have switches. Keep them and remember each channel's
    // last audible level independently, so mute can be undone with one tap.
    this.mix = {}
    this.levels = {}
    for (const [id] of channels) {
      const level = volume(saved?.levels?.[id])
      this.mix[id] = saved?.mix?.[id] !== false && level > 0
      this.levels[id] = level || 1
    }
    this._enabled = saved?.enabled !== false
    this._volume = volume(saved?.volume)
    this.group = 'cues'
  }

  persist(id) {
    const { enabled, volume, mix, levels } = this
    try { localStorage.setItem(key, JSON.stringify({ enabled, volume, mix, levels })) } catch { /* Keep it for this session */ }
    this.onStateChange?.(id)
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
    this.setLevel(id, value ? this.levels[id] : 0)
  }

  level(id) {
    return this.mix[id] ? this.levels[id] : 0
  }

  setLevel(id, value) {
    if (!Object.hasOwn(this.mix, id) || !Number.isFinite(value)) return
    const level = volume(value)
    if (level === this.level(id)) return
    this.mix[id] = level > 0
    if (level) this.levels[id] = level
    if (this.ctx) {
      this.bus[id].gain.setTargetAtTime(gainFor(level), this.ctx.currentTime, 0.016)
      if (!level) {
        this.stopHits(id)
        this.recordings?.mute(id)
      }
      if (this.audition?.id === id) {
        if (level) this.audition.gain.gain.setTargetAtTime(gainFor(level), this.ctx.currentTime, 0.016)
        else this.stopPreview()
      }
    }
    this.persist(id)
  }

  connectChannels(c, master) {
    this.bus = {}
    this.groupOf = new WeakMap()
    for (const [id] of channels) {
      const gain = this.bus[id] = c.createGain()
      gain.gain.value = gainFor(this.level(id))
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

  // A preview joins the normal mix after the underwater filter, before
  // master volume and limiting. Never wake the paused world to hear it.
  balance() {
    const t = this.ctx.currentTime, sample = this.audition
    const audible = this.on || sample
    this.master.gain.setTargetAtTime(audible ? gainFor(this.volume) : 0, t, audible ? 0.022 : 0.012)
    this.scene.gain.setTargetAtTime(this.on && !sample?.solo ? 1 : 0, t, sample ? 0.012 : 0.04)
    if (sample) sample.gain.gain.setTargetAtTime(gainFor(this.level(sample.id)), t, 0.008)
  }

  // A silent gain still leaves every looping source and processor running.
  // Give the master fade and audio output queue time to drain, then suspend.
  // A normal pause leaves the context available for effect previews.
  rest() {
    const c = this.ctx
    clearTimeout(this.sleepTimer)
    if (!c?.suspend || c.state !== 'running' || this.enabled && this.volume && !globalThis.document?.hidden) return
    this.sleepTimer = setTimeout(() => {
      if (this.ctx !== c || c.state !== 'running' || this.enabled && this.volume && !globalThis.document?.hidden) return
      // A mute may be reversed while the audio thread is still stopping.
      c.suspend().then(() => {
        if (this.ctx === c && this.enabled && this.volume && !globalThis.document?.hidden && c.state === 'suspended')
          return c.resume()
      }).catch(() => {})
    }, 300)
  }

  output() {
    if (!this.ctx) return
    const on = this.active && this.enabled && this.volume > 0 && !globalThis.document?.hidden
    if (this.audition && (!this.enabled || !this.volume)) this.stopPreview()
    if (!on) {
      this.step = null
      this.stopHits()
      if (this.on || !this.enabled || !this.volume) this.recordings?.silence()
    }
    this.on = !!on
    this.balance()
    this.rest()
  }

  // All components of a cue go to the same fader. Nested sounds like a
  // touchdown's footsteps can still go to their own fader.
  withChannel(id, play) {
    if (!this.enabled || !this.volume || !this.mix[id] || !this.ctx || globalThis.document?.hidden) return
    const previous = this.group
    this.group = id
    try { play() } finally { this.group = previous }
  }
}
