import { tyreContact } from './mtb-audio.js'
import { footstep } from './footing.js'

// Reuse the decoded files and actual cues. A switch to another channel
// invalidates any pending load before it can schedule a sound.
const assets = {
  music: ['first-light'], trees: ['fir'], birds: ['songbirds'], water: ['creek', 'falls'],
  canopy: ['lines'], doors: ['latch', 'door'], fire: ['hearth'], train: ['wheels'], whistle: ['whistle'],
}
const cues = {
  suit: 'flip', canopy: 'deploy', doors: 'shut', whistle: 'whistle',
  lifts: 'doors', impact: 'splash', cues: 'gate',
}

export class Audition {
  constructor(sound, id) {
    this.sound = sound
    this.id = id
    this.hits = new Set()
    // Leave the title score at the same playhead when adjusting its level.
    this.solo = id !== 'music' || !sound.recordings.voices.has('first-light')
    this.gain = sound.ctx.createGain()
    this.gain.gain.value = 0
    this.gain.connect(sound.master)
  }

  async start() {
    const { sound, id } = this
    if (!this.solo) return this.extend()
    if (assets[id]) {
      // Decoding the title track can take longer than the audition on a
      // phone. Give it a separate deadline and ignore late completions.
      this.loading = true
      this.timer = setTimeout(() => sound.stopPreview(), 5000)
      await Promise.all(assets[id].map(key => sound.recordings.load(key)?.ready))
      if (sound.audition !== this) return
      this.loading = false
    }
    this.strike()
  }

  strike() {
    const { sound, id } = this
    this.initial = sound.level(id) * sound.volume
    // Only these synchronous cue builders write to the preview. The game
    // keeps its own pending sounds, footsteps and environmental clocks.
    sound.sampling = this
    try {
      sound.withChannel(id, () => this.play())
    } finally {
      sound.sampling = null
    }
    this.extend()
  }

  extend() {
    if (this.loading) return
    const { sound, id } = this
    clearTimeout(this.timer)
    // Moving a fader changes the gain on the existing voices. If a short
    // sound has already died away, let it play once at the settled level.
    if (this.solo && !this.hits.size) {
      const changed = Math.abs(sound.level(id) * sound.volume - this.initial) >= 0.04
      this.timer = setTimeout(() => changed ? this.strike() : sound.stopPreview(), 125)
    } else {
      this.timer = setTimeout(() => sound.stopPreview(), id === 'canopy' ? 2100 : 1650)
    }
  }

  stop() {
    clearTimeout(this.timer)
    const { sound, id } = this, t = sound.ctx.currentTime
    this.gain.gain.setTargetAtTime(0, t, 0.008)
    for (const src of this.hits) src.stop(t + 0.05)
    if (!sound.active) {
      for (const key of assets[id] ?? []) {
        if (id === 'music' || sound.recordings.cache.get(key)?.pending) sound.recordings.forget(key)
      }
      sound.recordings.nextTrim = 0
      sound.recordings.trim(t)
    }
  }

  // Short stretches of the same filtered noise used by the continuous
  // layers, without retuning the pilot's own speed and terrain in pause.
  texture(volume, frequency, resonance = 0, pan = 0) {
    const { sound, id } = this, c = sound.ctx
    const source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain()
    source.buffer = sound.noise
    source.loop = true
    filter.type = resonance ? 'bandpass' : 'lowpass'
    filter.Q.value = resonance || -2
    filter.frequency.value = frequency
    gain.gain.value = volume
    source.connect(filter).connect(gain)
    sound.route(c, gain, pan)
    sound.track(source, id)
    source.start(c.currentTime, Math.random() * sound.noise.duration)
  }

  play() {
    const { sound: s, id } = this
    if (cues[id]) return s.event(cues[id], id === 'cues' ? 0.75 : 1)
    const clip = (key, level, offset = 0) => s.recordings.hit(key, level, 0, 1, 0, offset)
    if (id === 'music') clip('first-light', 0.31, 0.17)
    if (id === 'wind') {
      this.texture(0.52, 217)
      for (const side of [-1, 1]) this.texture(0.19, 1350, 0, 0.88 * side)
    }
    if (id === 'trees') {
      clip('fir', 0.13, 4)
      s.brush(28, 0.8, 0.18)
    }
    if (id === 'birds') clip('songbirds', 0.31, 8.56)
    if (id === 'water') {
      clip('creek', 0.29, 1)
      clip('falls', 0.22, 1)
      this.texture(0.23, 405)
    }
    if (id === 'cave') {
      this.texture(0.28, 221, 5.5)
      this.texture(0.28, 376, 7)
      s.event('drip')
    }
    if (id === 'boots') footstep(s, 'snow', 1, -0.4, 3)
    if (id === 'bike') {
      this.texture(0.23, 1140)
      tyreContact(s, 0.76, 0.27)
    }
    if (id === 'snow') {
      this.texture(0.35, 1170)
      this.texture(0.21, 2060, 0.6)
    }
    if (id === 'grind') {
      this.texture(0.33, 2110, 3.2)
      s.event('clank')
    }
    if (id === 'fire') {
      clip('hearth', 0.61, 2.15)
      this.texture(0.38, 410)
      s.event('crack')
    }
    if (id === 'train') {
      clip('wheels', 0.65, 1)
      this.texture(0.51, 215)
      s.event('chuff', 0.8)
    }
  }
}
