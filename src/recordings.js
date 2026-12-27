// Small location recordings add detail on top of the continuous physical
// layers. Keep them local so the same files work in the offline pack.
export const clips = {
  'first-light': 'music', fir: 'trees', songbirds: 'birds', creek: 'water', falls: 'water',
  hearth: 'fire', wheels: 'train', whistle: 'whistle', latch: 'doors', door: 'doors', lines: 'canopy',
}
const loops = new Set(['creek', 'fir', 'hearth', 'wheels', 'songbirds', 'falls'])
const target = (param, value, t, lag) => param.setTargetAtTime(value, t, lag)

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
  }

  load(id) {
    const c = this.sound.ctx
    if (!c?.decodeAudioData || !this.sound.mix[clips[id]]) return
    const asset = this.cache.get(id)
    if (asset && (!asset.retry || asset.retry > c.currentTime)) return asset
    const item = {}
    this.cache.set(id, item)
    // Never hold up the first frame or the controls on a slow connection.
    item.ready = fetch('./audio/' + id + '.mp3').then(response => {
      if (!response.ok) throw Error('Unavailable recording')
      return response.arrayBuffer()
    }).then(bytes => c.decodeAudioData(bytes)).then(buffer => {
      if (loops.has(id)) item.range = seam(buffer)
      item.buffer = buffer
    }).catch(() => { item.retry = c.currentTime + 30 })
    return item
  }

  // Play only the loops in earshot. Release the large stereo title
  // buffer after fade-out so it never stays resident for a whole run.
  bed(id, volume, pan = 0, rate = 1, cutoff = 14500, lag = 0.21) {
    const { ctx: c, bus, mix } = this.sound
    const t = c.currentTime, channel = clips[id]
    let voice = this.voices.get(id)
    if (volume < 0.0008 || !mix[channel]) {
      if (id === 'first-light') this.cache.delete(id)
      if (voice) {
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
    const source = c.createBufferSource(), gain = c.createGain()
    source.buffer = buffer
    source.playbackRate.value = rate
    const seconds = Math.min(length ?? Infinity, (buffer.duration - offset) / rate)
    if (seconds <= 0) return false
    const filter = c.createBiquadFilter()
    filter.Q.value = -3
    filter.frequency.value = cutoff
    source.connect(filter).connect(gain)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + (length ? 0.09 : 0.005))
    gain.gain.setValueAtTime(volume, t + seconds * (length ? 0.56 : 0.9))
    gain.gain.linearRampToValueAtTime(0, t + seconds)
    sound.route(c, gain, pan, sound.bus[clips[id]])
    sound.track(source, clips[id])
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
    this.cache.delete('first-light')
  }
}
