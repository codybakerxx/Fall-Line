// Short loops measured at 10 m/s. No new source for each pawl, plank or stone.
import { target } from './mix.js'
import { clamp } from './world.js'

const { abs, exp, floor, PI, random, sin } = Math

// Filter cutoffs in Hz and relative levels for the tread and loose stones.
const surfaces = {
  dirt:   { roll: 585, tread: 0.32, grit: 0.095, bite: 3200 },
  grass:  { roll: 290, tread: 0.26, grit: 0,     bite: 1320 },
  wood:   { roll: 320, tread: 0.15, grit: 0,     bite: 1700 },
  gravel: { roll: 690, tread: 0.29, grit: 0.36,  bite: 3860 },
  rock:   { roll: 830, tread: 0.32, grit: 0.23,  bite: 4550 },
}
const other = { ...surfaces.dirt, grit: 0 }

function pulseTrain(c, period, count, { decay, hz, ring, scatter = 0 }) {
  const length = floor(period * c.sampleRate)
  const buffer = c.createBuffer(1, length * count, c.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < count; i++) {
    const level = 1 - (0.4 + scatter * 0.55) * random()
    const start = i * length + floor(length * scatter * random())
    const pitch = hz * (1 + scatter * (random() - 0.5))
    for (let j = 0; j < length; j++) {
      const t = j / c.sampleRate
      const strike = (random() - 0.5) * exp(-t * decay)
      const body = sin(2 * PI * t * pitch) * 0.36 * exp(-t * ring)
      data[(start + j) % data.length] += level * (strike + body)
    }
  }
  return buffer
}

function loop(sound, buffer, filter) {
  const c = sound.ctx, src = c.createBufferSource(), gain = c.createGain()
  src.buffer = buffer
  src.loop = true
  gain.gain.value = 0
  const body = filter && c.createBiquadFilter()
  if (body) {
    body.type = filter
    src.connect(body).connect(gain)
  } else src.connect(gain)
  gain.connect(sound.bus.bike)
  // The mixer stops tracked sources even when pause skips the next bike update.
  sound.track(src, 'bike')
  src.start(c.currentTime, random() * buffer.duration)
  return { src, body, gain: gain.gain }
}

function wheels(sound, b) {
  const c = sound.ctx
  // Reuse the samples across pauses and remounts. Web Audio sources are single-use.
  const samples = sound.bikeBuffers ??= {
    hub: pulseTrain(c, 0.012, 24, { decay: 1900, hz: 2480, ring: 1320 }),
    planks: pulseTrain(c, 0.037, 16, { decay: 260, hz: 158, ring: 105, scatter: 0.09 }),
    gravel: pulseTrain(c, 0.028, 47, { decay: 725, hz: 1430, ring: 510, scatter: 0.94 }),
    disc: pulseTrain(c, 0.022, 19, { decay: 310, hz: 1060, ring: 380, scatter: 0.2 }),
  }
  return {
    tyre: loop(sound, sound.noise, 'lowpass'),
    scrub: loop(sound, sound.noise, 'bandpass'),
    hub: loop(sound, samples.hub),
    planks: loop(sound, samples.planks),
    gravel: loop(sound, samples.gravel),
    disc: loop(sound, samples.disc),
    stroke: floor(b.crank / PI), jumps: b.jumps, air: b.air, trick: b.trick,
  }
}

export function tyreContact(s, strength, delay = 0, surface = 'dirt', rough = false) {
  const wood = surface === 'wood'
  const { bite } = surfaces[surface] ?? other
  const pitch = 0.94 + 0.12 * random()
  s.burst(0.53 * strength, 0.22, 530 * pitch, 92, delay)
  s.burst(0.076 * strength, 0.17, (wood ? 175 : 124) * pitch, wood ? 132 : 63, delay + 0.01, 0, true)
  s.burst(0.21 * strength, 0.09, bite * pitch, 510, delay + 0.045, 0.13, false, 0.002)
  if (rough) {
    // A second knock through the frame, then the chain slaps the stay.
    s.burst(0.33 * strength, 0.15, 710, 95, delay + 0.086, -0.1)
    s.burst(0.14 * strength, 0.07, 4950 * pitch, 920, delay + 0.12, 0.21, false, 0.002)
  }
}

export function bikeSound(sound, b) {
  const t = sound.ctx.currentTime
  let kit = sound.wheels
  // A quick unmute can arrive before the old sources fire onended.
  const riding = b && sound.mix.bike
  if (kit && (!riding || !sound.hits.has(kit.tyre.src))) {
    for (const part of [kit.tyre, kit.scrub, kit.hub, kit.planks, kit.gravel, kit.disc])
      target(part.gain, 0, t, 0.013)
    sound.stopHits('bike')
    kit = sound.wheels = null
  }
  if (!riding) return
  if (!kit) kit = sound.wheels = wheels(sound, b)
  const { tyre, scrub, hub, planks, gravel, disc } = kit
  const wood = b.surface === 'wood', rock = b.surface === 'rock', grass = b.surface === 'grass'
  const speed = clamp(b.speed / 18)
  const load = b.air ? 0 : speed * (0.72 + 0.28 * clamp(b.compress + 0.45))
  const travel = clamp((abs(b.forkRate ?? 0) + abs(b.shockRate ?? 0)) / 24)
  const { roll, tread, grit } = surfaces[b.surface] ?? other
  target(tyre.body.frequency, roll + speed * (grass ? 410 : 758) + b.skid * 580, t, 0.04)
  target(tyre.gain, load * (tread + 0.11 * b.skid), t, 0.026)

  // A soft brush through grass, damper hiss on bumps and a sharper scrape at lockup.
  const brush = grass ? 0.085 + 0.027 * sin((b.wheel ?? 0) * 0.59) : 0
  target(scrub.body.frequency, (grass ? 2450 : rock ? 1850 : 1150) + 810 * speed + 920 * b.skid, t, 0.034)
  target(scrub.gain, load * (brush + 0.11 * travel + 0.22 * b.skid), t, 0.018)
  target(gravel.gain, load * grit * (1 + 0.85 * b.skid + 0.45 * travel), t, 0.019)
  target(disc.gain, load * b.brake * (0.135 - 0.075 * b.skid), t, 0.015)
  target(hub.gain, speed * (b.air ? 0.096 : 0.067 * (1 - b.pedal) * (1 - b.skid)), t, 0.044)
  target(planks.gain, wood ? load * 0.31 : 0, t, 0.018)
  const rate = clamp(b.speed / 10, 0.18, 2.2)
  target(hub.src.playbackRate, rate, t, 0.05)
  target(planks.src.playbackRate, rate, t, 0.03)
  target(gravel.src.playbackRate, rate, t, 0.03)
  target(disc.src.playbackRate, rate * (1 - 0.45 * b.skid), t, 0.025)
  const stroke = floor(b.crank / PI)
  sound.withChannel('bike', () => {
    if (!kit.air && b.air) sound.burst(0.11, 0.18, 520, 2100, 0, 0, false, 0.045)
    if (kit.trick !== b.trick && b.trick) sound.burst(0.16, 0.32, 1740, 340, 0, -0.24, false, 0.11)
    if (kit.stroke !== stroke && b.pedal && !b.air)
      sound.burst(0.067 * b.pedal, 0.08, 2620, 450, 0, stroke % 2 ? 0.18 : -0.18, false, 0.002)
    if (b.jumps > kit.jumps) {
      const rough = b.landing === 'Sketchy'
      const force = 0.29 + 0.2 * speed + 0.24 * travel + 0.1 * clamp(kit.air)
      tyreContact(sound, rough ? 1 : force, 0, b.surface, rough)
    }
  })
  kit.air = b.air
  kit.stroke = stroke
  kit.jumps = b.jumps
  kit.trick = b.trick
}
