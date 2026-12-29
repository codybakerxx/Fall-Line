import { target } from './mix.js'

// Small location recordings add detail on top of the continuous physical
// layers. Keep them local so the same files work in the offline pack.
export const clips = {
  'first-light': 'music', fir: 'trees', songbirds: 'birds', creek: 'water', falls: 'water',
  hearth: 'fire', wheels: 'train', whistle: 'whistle', latch: 'doors', door: 'doors', lines: 'canopy',
}
const loops = new Set(['creek', 'fir', 'hearth', 'wheels', 'songbirds', 'falls'])
const quick = new Set(['latch', 'door', 'lines'])
const idleBytes = 4 * 1024 * 1024

// Fold the head into the tail once after decoding. Avoid encoder padding
// on both ends, including browsers that decode extra silent MP3 frames.
function seam(buffer) {
  const cut = Math.round(buffer.sampleRate * 0.08)
  const n = Math.round(buffer.sampleRate * 0.48)
  const end = buffer.length - cut
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const a = buffer.getChannelData(channel)
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1) * Math.PI / 2
      a[end - n + i] = a[end - n + i] * Math.cos(u) + a[cut + i] * Math.sin(u)
    }
  }
  return [(cut + n) / buffer.sampleRate, end / buffer.sampleRate]
}

export class Recordings {
  constructor(sound) {
    this.sound = sound
    this.cache = new Map()
    this.voices = new Map()
    this.nextTrim = 0
  }

  forget(id) {
    const item = this.cache.get(id)
    if (!item) return
    this.cache.delete(id)
    item.pending?.abort()
  }

  mute(channel) {
    for (const id of this.cache.keys()) if (clips[id] === channel) {
      if (this.voices.has(id)) this.bed(id, 0, 0, 1, 14500, 0.018)
      this.forget(id)
    }
  }

  // Budget optional, decoded recordings only. Active loops and tiny
  // latency-sensitive cues stay ready. No per-frame sorting or copies.
  trim(t) {
    if (t < this.nextTrim) return
    this.nextTrim = t + 1
    let bytes = 0
    const idle = []
    for (const [id, item] of this.cache) {
      // The title is released directly by bed() or stopPreview(). It might
      // finish decoding just before the frame that creates its first voice.
      if (!item.buffer || id === 'first-light' || quick.has(id) || this.voices.has(id) || this.sound.audition?.id === clips[id]) continue
      if (t - item.used > 20) this.forget(id)
      else {
        bytes += item.bytes
        idle.push(item)
      }
    }
    if (bytes <= idleBytes) return
    idle.sort((a, b) => a.used - b.used)
    for (const item of idle) {
      this.forget(item.id)
      bytes -= item.bytes
      if (bytes <= idleBytes) break
    }
  }

  load(id) {
    const c = this.sound.ctx
    if (!c?.decodeAudioData || !this.sound.enabled || !this.sound.volume || !this.sound.mix[clips[id]] || globalThis.document?.hidden) return
    const asset = this.cache.get(id)
    if (asset && (!asset.retry || asset.retry > c.currentTime)) {
      asset.used = c.currentTime
      return asset
    }
    const item = { id, used: c.currentTime, pending: new AbortController() }
    this.cache.set(id, item)
    // Never hold up the first frame or the controls on a slow connection.
    item.ready = fetch('./audio/' + id + '.mp3', { signal: item.pending.signal }).then(response => {
      if (!response.ok) throw Error('Unavailable recording')
      return response.arrayBuffer()
    }).then(bytes => this.cache.get(id) === item && c.decodeAudioData(bytes)).then(buffer => {
      // Decoding already handed to the audio device cannot be cancelled.
      // Ignore late completion after mute, leaving the menu, or a retry.
      if (!buffer || this.cache.get(id) !== item) return
      if (loops.has(id)) item.range = seam(buffer)
      item.buffer = buffer
      item.bytes = buffer.length * buffer.numberOfChannels * 4
    }).catch(() => { item.retry = c.currentTime + 30 }).finally(() => { item.pending = null })
    return item
  }

  // Play only the loops in earshot. Release the large stereo title
  // buffer after fade-out so it never stays resident for a whole run.
  bed(id, volume, pan = 0, rate = 1, cutoff = 14500, lag = 0.21) {
    const { ctx: c, bus, mix } = this.sound
    const t = c.currentTime, channel = clips[id]
    let voice = this.voices.get(id)
    if (volume < 0.0008 || !mix[channel]) {
      if (id === 'first-light' && this.sound.audition?.id !== 'music') this.forget(id)
      if (voice) {
        const item = this.cache.get(id)
        if (item) item.used = t
        target(voice.gain.gain, 0, t, lag)
        voice.source.stop(t + lag * 6)
        this.voices.delete(id)
      }
      return
    }
    if (!voice) {
      const item = this.load(id)
      if (!item?.buffer) return
      const source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain()
      const position = channel !== 'music' && c.createStereoPanner?.()
      gain.gain.value = 0
      filter.frequency.value = cutoff
      filter.Q.value = -3
      source.buffer = item.buffer
      source.loop = true
      source.playbackRate.value = rate
      if (item.range) [source.loopStart, source.loopEnd] = item.range
      source.connect(filter).connect(gain)
      if (position) {
        position.pan.value = pan
        gain.connect(position).connect(bus[channel])
      } else gain.connect(bus[channel])
      source.start(t, item.range ? item.range[0] + Math.random() * (item.range[1] - item.range[0]) : 0)
      voice = { source, gain, filter, position }
      this.voices.set(id, voice)
    }
    target(voice.gain.gain, volume, t, lag)
    if (voice.position) target(voice.position.pan, pan, t, 0.105)
    target(voice.filter.frequency, cutoff, t, lag)
    target(voice.source.playbackRate, rate, t, 0.14)
  }

  // Time-critical hits never play late. Their synthesized components can
  // play alone if this is the first frame or the recording isn't available.
  hit(id, volume, pan = 0, rate = 1, delay = 0, offset = 0, length, cutoff = 15600) {
    const { sound } = this, { ctx: c } = sound
    if (!sound.enabled || !sound.volume || !sound.mix[clips[id]] || volume <= 0) return false
    const buffer = this.load(id)?.buffer
    if (!buffer) return false
    const t = c.currentTime + delay
    const seconds = Math.min(length ?? Infinity, (buffer.duration - offset) / rate)
    if (seconds <= 0) return false
    const source = c.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    const { gain, filter } = sound.processor(source, clips[id], pan, true)
    filter.Q.value = -3
    filter.frequency.value = cutoff
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + (length ? 0.09 : 0.005))
    gain.gain.setValueAtTime(volume, t + seconds * (length ? 0.56 : 0.9))
    gain.gain.linearRampToValueAtTime(0, t + seconds)
    source.start(t, offset)
    source.stop(t + seconds)
    return true
  }

  silence() {
    const t = this.sound.ctx.currentTime
    for (const { source, gain } of this.voices.values()) {
      target(gain.gain, 0, t, 0.018)
      source.stop(t + 0.11)
    }
    this.voices.clear()
    for (const [id, item] of this.cache) {
      if (item.pending || !quick.has(id)) this.forget(id)
    }
  }
}
