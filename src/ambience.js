import { target } from './mix.js'

// Sound sources move relative to the rider. Levels here are linear, before
// the user's channel switches and the output limiter.
const unit = x => Math.max(0, Math.min(1, x))
const attenuate = (d, scale, end) => unit((end - d) / (end * 0.25)) / Math.sqrt(1 + (d / scale) ** 2)

export class Ambience {
  whistleIn = 9
  burnIn = 0
  beat = null

  update(sound, speed, dt, {
    menu = false, indoors = 0, underwater = false, ice = 0, chute = 0, night = 0,
    brook = 0, roar = 0, brookPan = 0, roarPan = 0, woods = 0, birdPan = 0,
    warmth = 0, firePan = 0, train, burner = Infinity, replay = false,
  }) {
    const { recordings: clips, ctx: c } = sound, t = c.currentTime
    const air = unit(speed / 87)
    const outside = (1 - 0.9 * indoors) * (1 - 0.72 * ice) * (underwater ? 0.08 : 1)
    const gust = 0.08 * Math.sin(1.47 * t) + 0.06 * Math.sin(0.43 * t)
    const mod = (p, value, lag = 0.18) => target(p, value, t, lag)
    const place = (layer, value) => {
      if (layer.position) mod(layer.position.pan, value, 0.09)
    }

    clips.bed('first-light', menu ? 0.31 : 0, 0, 1, 14500, menu ? 0.38 : 0.17)
    // Keep the title scene outdoors even when the chosen start is a balloon.
    // In play the birds only call from the crowns of nearby mature trees.
    const grove = menu ? 0.67 : woods * outside
    clips.bed('fir', grove * (0.098 + gust * 0.33 + 0.075 * air), birdPan * 0.37, 0.92 + gust, 8000)
    const birds = menu ? 0.19 : 0.32 * grove * (1 - 0.94 * night) * (1 - air) * (1 + 0.45 * chute)
    const calls = unit(0.58 + 0.42 * Math.sin(t * 0.27 + 0.5) + 0.56 * Math.cos(t * 0.53))
    clips.bed('songbirds', birds * (0.07 + 0.93 * calls), 0.68 * birdPan + Math.sin(t * 0.57) * 0.22,
      1.02 + 0.085 * Math.sin(t * 0.29), 9100, 0.29)

    const hush = outside * (1 - air * 0.47)
    const [fall, run] = sound.water
    const current = menu ? 0.14 : brook
    // A low diffuse body remains underneath the detailed field recordings.
    // Spatialize only the direct sound. The pool still fills the gorge.
    if (roar) mod(fall.filter.frequency, 180 + 395 * roar + 48 * gust, 0.25)
    mod(fall.gain.gain, 0.42 * roar * hush * (1 + 0.5 * gust), 0.25)
    if (current || roar) mod(run.filter.frequency, 1170 + 420 * gust + 224 * Math.sin(t * 1.9))
    mod(run.gain.gain, (0.174 * current + 0.068 * roar) * hush * (1 + gust))
    place(fall, roarPan * 0.36)
    place(run, brookPan * 0.62)
    // Leave space for individual boot splashes when wading midstream.
    clips.bed('creek', 0.32 * current * hush, menu ? -0.32 : brookPan * 0.83, 0.97 + gust * 0.18,
      1650 + 8900 * current * outside)
    clips.bed('falls', 0.4 * roar * hush, 0.61 * roarPan, 0.94, 1000 + 9400 * roar * outside)

    sound.cave.forEach((tone, i) => {
      if (ice) mod(tone.filter.frequency, (i ? 318 : 187) * (1 + 0.35 * air + 0.3 * gust))
      mod(tone.gain.gain, ice * (0.1 + 0.62 * air) * (1 + gust))
    })
    if (ice > 0.4 && Math.random() < dt * 0.68) sound.event('drip')
    // Through the doorway and upstairs the crisp burning pitch recedes
    // faster than the low sound of the fire drawing up the chimney.
    const fire = Math.sqrt(warmth) * indoors
    if (fire) mod(sound.fire.filter.frequency, 146 + 270 * warmth + 130 * gust)
    mod(sound.fire.gain.gain, fire * (0.38 + gust))
    place(sound.fire, firePan * 0.43)
    clips.bed('hearth', fire * 0.61, firePan * 0.7, 0.92 + gust * 0.28, 960 + 11300 * warmth)
    if (fire && Math.random() < dt * (1.8 + 4.6 * warmth)) sound.event('crack', fire * 1.22, firePan * 0.6)

    const { off = Infinity, beat = 0, pan = 0, wheelOff = Infinity, wheelPan = 0,
      approach = 0, speed: pace = 0 } = train ?? {}
    const engine = attenuate(off, 52, 670) * outside
    const wheels = attenuate(wheelOff, 32, 470) * outside
    const doppler = 343 / (343 - Math.max(-24, Math.min(24, approach)))
    mod(sound.railBed.gain.gain, 0.44 * wheels + 0.13 * engine)
    mod(sound.railBed.filter.frequency, 106 + 121 * wheels)
    place(sound.railBed, wheelPan * 0.61)
    // Move both calls with the engine, even if it passes the listener
    // between the first and second blasts.
    if (sound.whistlePan) mod(sound.whistlePan.pan, 0.68 * pan, 0.14)
    clips.bed('wheels', 0.72 * wheels, wheelPan * 0.85, Math.max(0.65, pace / 8.6) * doppler, 740 + 10700 * wheels)
    // Align the stack with the animated pistons. Seeking or a slow frame
    // plays at most one beat. There is no backlog of missed notes.
    const count = Math.floor(beat)
    if (engine && this.beat != null && count !== this.beat) {
      sound.event('chuff', engine * (count % 2 ? 0.81 : 1), pan * 0.81)
    }
    this.beat = engine ? count : null
    if (off < 1350 && !replay) {
      clips.load('whistle')
      this.whistleIn -= dt
      if (this.whistleIn <= 0) {
        this.whistleIn = 135 + Math.random() * 55
        sound.event('whistle', attenuate(off, 230, 1350) * outside, 0, doppler)
      }
    }
    this.burnIn -= dt
    if (this.burnIn <= 0 && burner < 160) {
      this.burnIn = 0.5
      sound.event('burner', Math.min(1, 14 / Math.max(burner, 6)) * outside)
    }
  }
}
