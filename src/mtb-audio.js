// Spatially short loops. Speed changes their rate continuously, even when
// the display drops frames. No new source for each pawl click or plank.
import { target } from './mix.js'
import { clamp } from './world.js'

const { exp, floor, min, PI, random, sin } = Math
function pulseTrain(c, period, count, timber) {
  const length = floor(period * c.sampleRate)
  const buffer = c.createBuffer(1, length * count, c.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < count; i++) {
    const level = 0.6 + random() * 0.4
    for (let j = 0; j < length; j++) {
      const t = j / c.sampleRate
      const strike = (random() - 0.5) * exp(-t * (timber ? 260 : 1900))
      const ring = sin(2 * PI * t * (timber ? 158 : 2480)) * 0.36 * exp(-t * (timber ? 105 : 1320))
      data[i * length + j] = level * (strike + ring)
    }
  }
  return buffer
}

function loop(sound, buffer, filter = false) {
  const c = sound.ctx, src = c.createBufferSource(), gain = c.createGain()
  src.buffer = buffer
  src.loop = true
  gain.gain.value = 0
  const body = filter && c.createBiquadFilter()
  if (body) src.connect(body).connect(gain)
  else src.connect(gain)
  gain.connect(sound.bus.bike)
  src.start(c.currentTime)
  return { src, body, gain: gain.gain }
}

export function tyreContact(s, strength, delay = 0) {
  s.burst(0.53 * strength, 0.22, 530, 92, delay)
  s.burst(0.076 * strength, 0.17, 124, 63, delay + 0.01, 0, true)
  s.burst(0.21 * strength, 0.09, 3200, 510, delay + 0.045, 0.13, false, 0.002)
}

export function bikeSound(sound, b) {
  const c = sound.ctx, t = c.currentTime
  let kit = sound.wheels
  if (!b || !sound.mix.bike) {
    if (kit) {
      for (const part of [kit.tyre, kit.hub, kit.planks]) {
        target(part.gain, 0, t, 0.013)
        part.src.stop(t + 0.09)
      }
      sound.wheels = null
    }
    return
  }
  if (!kit) kit = sound.wheels = {
    tyre: loop(sound, sound.noise, true),
    hub: loop(sound, pulseTrain(c, 0.012, 24, false)),
    planks: loop(sound, pulseTrain(c, 0.037, 16, true)),
    stroke: 0, jumps: b.jumps, air: b.air, trick: b.trick,
  }
  const { tyre, hub, planks } = kit
  const wood = b.surface === 'wood', rock = b.surface === 'rock'
  const speed = clamp(b.speed / 18)
  const load = b.air ? 0 : speed * (0.72 + 0.28 * clamp(b.compress + 0.45))
  target(tyre.body.frequency, (wood ? 320 : rock ? 830 : 585) + speed * 758 + b.skid * 1780, t, 0.04)
  target(tyre.gain, load * ((wood ? 0.15 : 0.32) + 0.23 * b.skid + 0.08 * b.brake), t, 0.026)
  target(hub.gain, speed * (b.air ? 0.096 : 0.067 * (1 - b.pedal) * (1 - b.skid)), t, 0.044)
  target(planks.gain, wood ? load * 0.31 : 0, t, 0.018)
  const rate = clamp(b.speed / 10, 0.18, 2.2)
  target(hub.src.playbackRate, rate, t, 0.05)
  target(planks.src.playbackRate, rate, t, 0.03)
  const stroke = floor(b.crank / PI)
  sound.withChannel('bike', () => {
    if (!kit.air && b.air) sound.burst(0.11, 0.18, 520, 2100, 0, 0, false, 0.045)
    if (kit.trick !== b.trick && b.trick) sound.burst(0.16, 0.32, 1740, 340, 0, -0.24, false, 0.11)
    if (kit.stroke !== stroke && b.pedal && !b.air)
      sound.burst(0.067 * b.pedal, 0.08, 2620, 450, 0, stroke % 2 ? 0.18 : -0.18, false, 0.002)
    if (b.jumps !== kit.jumps) tyreContact(sound, b.landing === 'Sketchy' ? 1 : min(0.73, 0.35 + 0.26 * speed))
  })
  kit.air = b.air
  kit.stroke = stroke
  kit.jumps = b.jumps
  kit.trick = b.trick
}
