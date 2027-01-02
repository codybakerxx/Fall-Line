import assert from 'node:assert/strict'
import test from 'node:test'
import { Sound, channels } from '../src/audio.js'
import { target } from '../src/mix.js'

// The Sound tab warms the optional audition module before testing cues.
await new Sound().preparePreview()

// Record calls to the real mixer, including scheduled gain changes and source
// lifetimes. No speakers, Web Audio polyfill or timing-sensitive waits in CI.
function record({ stereo = true } = {}) {
  const sources = []
  const c = { currentTime: 0, state: 'running', sampleRate: 44100, destination: {} }
  class Param {
    setValueAtTime(value, t) {
      assert.ok(Number.isFinite(value))
      assert.ok(t >= c.currentTime)
      this.value = value
    }
    setTargetAtTime(value, t, lag) {
      assert.ok(lag > 0)
      this.setValueAtTime(value, t)
    }
    linearRampToValueAtTime(value, t) {
      this.setValueAtTime(value, t)
    }
    exponentialRampToValueAtTime(value, t) {
      assert.ok(value > 0)
      this.setValueAtTime(value, t)
    }
  }
  c.createBuffer = (channels, count, rate) => ({
    duration: count / rate,
    getChannelData: () => new Float32Array(count),
  })
  const node = () => ({
    frequency: new Param(),
    gain: new Param(),
    Q: {},
    pan: new Param(),
    connect(to) {
      this.to = to
      return to
    },
  })
  c.createBufferSource = c.createOscillator = () => ({
    ...node(),
    playbackRate: new Param(),
    start(time, offset) {
      this.startTime = time
      this.offset = offset
      sources.push(this)
    },
    stop(time) {
      this.stopTime = time
    },
  })
  c.createGain = c.createBiquadFilter = node
  if (stereo) c.createStereoPanner = node
  c.createDynamicsCompressor = () => ({
    ...node(),
    threshold: {},
    knee: {},
    ratio: {},
    attack: {},
    release: {},
  })
  c.createWaveShaper = () => (c.safety = node())
  const sound = new Sound()
  sound.build(c)
  sound.ctx = c
  return { sound, c, sources }
}

test('continuous automation skips repeated values while preserving fades through silence', () => {
  const sent = [], param = { setTargetAtTime: v => sent.push(v) }
  for (const v of [0, 0, 0.00001, 0, 0.5, 0.5, 0.5001, 0.5003, 0]) target(param, v, 1, 0.1)
  assert.deepEqual(sent, [0, 0.00001, 0, 0.5, 0.5003, 0])
})

test('a completed burst releases processing nodes, never the one-shot source, for another channel', () => {
  const { sound, sources } = record()
  sound.burst(0.5, 0.1, 980, 100, 0, 0.9)
  const first = sources.at(-1), filter = first.to, gain = filter.to, pan = gain.to
  let cancelled = 0
  for (const node of [first, filter, gain, pan]) node.disconnect = () => { node.to = null }
  gain.gain.cancelScheduledValues = filter.frequency.cancelScheduledValues = () => cancelled++
  first.onended()
  assert.equal(cancelled, 2)
  sound.withChannel('impact', () => sound.burst(0.3, 0.1, 700, 230, 0, -0.4))
  const second = sources.at(-1)
  assert.notEqual(second, first)
  assert.equal(second.to, filter)
  assert.equal(pan.pan.value, -0.4)
  assert.equal(pan.to, sound.bus.impact)
})

test('quiet recordings expire by age and decoded size while active loops and short cues stay ready', () => {
  const { sound } = record(), clips = sound.recordings
  for (const [id, used] of [['fir', 9], ['creek', 0], ['wheels', 23], ['hearth', 24], ['latch', 0]]) {
    clips.cache.set(id, { id, used, bytes: 3 * 1024 ** 2, buffer: {} })
  }
  clips.voices.set('fir', {})
  clips.trim(25)
  assert.deepEqual([...clips.cache.keys()], ['fir', 'hearth', 'latch'])
  clips.trim(46)
  assert.deepEqual([...clips.cache.keys()], ['fir', 'latch'])
})

test('Airspeed swells and brightens the wind, immersion muffles it and headroom stays bounded', () => {
  const { sound, c } = record()
  let last = 0,
    hz = 0
  for (const speed of [0, 10, 44, 65, 85]) {
    sound.update(speed, 0, true, 1 / 60)
    assert.ok(sound.air[0].gain.gain.value > last)
    assert.ok(sound.air[0].filter.frequency.value > hz)
    last = sound.air[0].gain.gain.value
    hz = sound.air[0].filter.frequency.value
  }
  sound.update(7, 0, true, 1 / 60, { underwater: true })
  assert.ok(sound.depth.frequency.value < 450)
  const { curve, to } = c.safety
  assert.equal(to, c.destination)
  assert.equal(curve[1024], 0)
  assert.ok(curve.at(-1) < 0.8 && curve[0] > -0.8)
  assert.ok(curve.every((v, i) => !i || v >= curve[i - 1]))
})

test('A roll sweeps through the stereo field, holds silent when inverted and needs no transient sources', () => {
  const { sound, sources } = record()
  const count = sources.length
  for (const side of [1, -1]) {
    const move = { spread: 1, roll: (side * Math.PI) / 2, stuntRate: side * 7 }
    sound.update(53, 0, true, 1 / 60, move)
    const [left, right] = sound.spin.map((layer) => layer.gain.gain.value)
    assert.equal(Math.sign(right - left), side)
    assert.ok(sound.fabric.every((layer) => layer.gain.gain.value > 0))
  }
  sound.update(53, 0, true, 1 / 60, { spread: 1, roll: Math.PI, stuntRate: 0 })
  assert.ok(sound.spin.every((layer) => layer.gain.gain.value === 0))
  assert.equal(sources.length, count)
})

test('Stride timing alternates feet and stops with the push off, even if walk is still fading', () => {
  const { sound, c } = record()
  const sides = []
  const boot = sound.boot.bind(sound)
  sound.boot = (force) => {
    boot(force)
    sides.push(Math.sign(sound.foot))
  }
  let cycle = 0
  for (let i = 0; i < 60; i++) {
    c.currentTime += 1 / 60
    cycle += 1.6 / 60
    sound.update(3.3, 1, true, 1 / 60, { cycle })
  }
  assert.deepEqual(sides, [-1, 1, -1])
  sound.event('jump')
  sound.update(8, 1, true, 0.35, { cycle: null })
  assert.deepEqual(sides, [-1, 1, -1, 1])
  assert.ok([...sound.hits].every((s) => s.stopTime > s.startTime))
})

test('Pause and mute stop scheduled sounds, including in mono fallback', () => {
  const { sound, c, sources } = record({ stereo: false })
  sound.update(44, 0, true, 1 / 60)
  for (const event of ['deploy', 'impact', 'splash', 'flop', 'touchdown', 'haul', 'bundle', 'flap']) sound.event(event)
  const pending = [...sound.hits]
  assert.ok(pending.length > 0)
  c.currentTime = 0.01
  sound.update(0, 0, false, 0)
  assert.equal(sound.master.gain.value, 0)
  assert.ok(pending.every((s) => s.stopTime <= c.currentTime + 0.09))
  assert.equal(sound.hits.size, 0)
  sound.enabled = false
  const count = sources.length
  sound.update(44, 0, true, 1 / 60)
  sound.event('jump')
  assert.equal(sources.length, count)
  assert.equal(sound.master.gain.value, 0)
  sound.enabled = true
  sound.update(44, 0, true, 1 / 60)
  assert.equal(sound.master.gain.value, 1)
})

test('airflow quiets the tucked cloth while a canopy flip still sweeps across the listener', () => {
  const { sound } = record()
  sound.update(71, 0, true, 1 / 60, { spread: 1 })
  const inflated = sound.fabric[0].gain.gain.value
  sound.update(71, 0, true, 1 / 60, { spread: 1, tuck: 1 })
  assert.ok(sound.fabric[0].gain.gain.value < 0.45 * inflated)
  sound.update(17, 0, true, 1 / 60, { chute: 1, stuntRate: 4.5, loop: Math.PI / 2 })
  const [left, right] = sound.spin.map((s) => s.gain.gain.value)
  assert.ok(right > left && left > 0)
})

test('Falls roar low, brooks run high, and both fade out behind a door', () => {
  const { sound } = record()
  const [fall, run] = sound.water
  sound.update(0, 0, true, 1 / 60)
  assert.equal(fall.gain.gain.value + run.gain.gain.value, 0)
  sound.update(0, 0, true, 1 / 60, { roar: 1, brook: 0.6 })
  const loud = fall.gain.gain.value
  assert.ok(loud > 0.4 && run.gain.gain.value > 0.15 && fall.filter.frequency.value < run.filter.frequency.value)
  sound.update(0, 0, true, 1 / 60, { roar: 1, brook: 0.6, indoors: 1 })
  assert.ok(fall.gain.gain.value < loud * 0.3)
})

test('a brush rustles on the side touched and becomes brighter, louder and shorter with speed', () => {
  const { sound, sources } = record()
  const notes = []
  const burst = sound.burst.bind(sound)
  sound.burst = (...args) => { notes.push(args); burst(...args) }
  const n = sources.length
  sound.brush(6, 0.5, -1)
  sound.brush(53, 0.5, 1)
  assert.equal(sources.length, n + 10)
  const slow = notes[0], fast = notes[5]
  assert.ok(fast[0] > slow[0] && fast[1] < slow[1] && fast[2] > slow[2])
  assert.ok(slow[5] < 0 && fast[5] > 0)
  assert.ok(sources.slice(n).every(s => s.stopTime > s.startTime && s.stopTime < 0.5))
  sound.enabled = false
  sound.brush(53, 1, 0)
  assert.equal(sources.length, n + 10)
})

test('balloon cloth gives a speed-dependent flap and the basket gives a hard thud', () => {
  const { sound } = record()
  const bursts = []
  sound.burst = (...args) => bursts.push(args)
  sound.balloonHit({ kind: 'fabric', speed: 9 })
  const soft = bursts.splice(0)
  sound.balloonHit({ kind: 'fabric', speed: 55 })
  const hard = bursts.splice(0)
  sound.balloonHit({ kind: 'basket', speed: 55 })
  assert.ok(hard[0][0] > soft[0][0] && hard[1][0] > soft[1][0])
  assert.ok(hard[0][1] > bursts[0][1])
  assert.ok(bursts.some(b => b[6]) && !hard.some(b => b[6]))
})

test('sound choices persist independently and a mute silences scheduled events between frames', t => {
  const data = new Map()
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: k => data.get(k), setItem: (k, v) => data.set(k, v),
  } })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  const { sound, sources } = record()
  sound.update(19, 0, true, 1 / 60)
  sound.event('deploy')
  sound.event('shut')
  const count = sources.length
  assert.deepEqual(new Set([...sound.hits].map(s => sound.groupOf.get(s))), new Set(['doors', 'canopy']))
  sound.setChannel('canopy', false)
  assert.equal(sound.bus.canopy.gain.value, 0)
  assert.ok([...sound.hits].every(s => sound.groupOf.get(s) === 'doors'))
  sound.event('deploy')
  assert.equal(sources.length, count)
  sound.volume = 0.4
  assert.ok(sound.master.gain.value > 0 && sound.master.gain.value < 0.4)
  sound.enabled = false
  assert.equal(sound.master.gain.value, 0)
  assert.equal(sound.hits.size, 0)
  const next = new Sound()
  assert.equal(next.volume, 0.4)
  assert.equal(next.enabled, false)
  assert.equal(next.mix.canopy, false)
  assert.equal(next.mix.doors, true)
  // This is the previous release's switch-only format.
  data.set('fall-line.audio', JSON.stringify({ volume: 0.85, mix: { music: false, trees: true } }))
  const upgraded = new Sound()
  assert.equal(upgraded.level('music'), 0)
  assert.equal(upgraded.level('trees'), 1)
  assert.equal(upgraded.level('wind'), 1)
  upgraded.setLevel('music', 0.37)
  upgraded.setLevel('wind', 0.18)
  upgraded.setChannel('music', false)
  upgraded.enabled = false
  const restored = record().sound
  assert.equal(restored.volume, 0.85)
  assert.equal(restored.enabled, false)
  assert.equal(restored.bus.music.gain.value, 0)
  assert.equal(restored.bus.wind.gain.value, 0.18 ** 1.65)
  restored.setChannel('music', true)
  assert.equal(restored.level('music'), 0.37)
  assert.equal(restored.bus.music.gain.value, 0.37 ** 1.65)
  assert.equal(restored.master.gain.value, 0)
  data.set('fall-line.audio', JSON.stringify({ levels: { music: 2, wind: -0.1, trees: 'bad' } }))
  const damaged = new Sound()
  assert.equal(damaged.level('music'), 1)
  assert.equal(damaged.level('wind'), 0)
  assert.equal(damaged.level('trees'), 1)
  data.set('fall-line.audio', 'broken')
  assert.equal(new Sound().volume, 1)
})

test('channel changes affect only their own gain and mute independently of the master', () => {
  const { sound } = record()
  sound.update(14, 0, true, 1 / 60)
  sound.volume = 0.77
  for (const [i, [id]] of channels.entries()) {
    const value = (i + 1) / 25
    sound.setLevel(id, value)
    assert.equal(sound.bus[id].gain.value, value ** 1.65)
    sound.setLevel(id, 0)
    assert.equal(sound.bus[id].gain.value, 0)
    assert.equal(sound.mix[id], false)
    sound.setChannel(id, true)
    assert.equal(sound.level(id), value)
  }
  sound.setLevel('missing', 0.5)
  sound.setLevel('music', NaN)
  assert.equal(sound.master.gain.value, 0.77 ** 1.65)
  assert.equal(Object.keys(sound.levels).length, channels.length)
  for (const [i, [id]] of channels.entries()) assert.equal(sound.bus[id].gain.value, ((i + 1) / 25) ** 1.65)

  sound.event('deploy')
  sound.event('shut')
  const playing = sound.hits.size
  sound.setLevel('doors', 0.12)
  assert.equal(sound.hits.size, playing)
  sound.setLevel('doors', 0)
  assert.ok(sound.hits.size > 0 && sound.hits.size < playing)
  assert.ok([...sound.hits].every(hit => sound.groupOf.get(hit) === 'canopy'))
})

test('train wheel clatter and whistle are independent, with minutes between calls and no remote calls', () => {
  const { sound } = record()
  const train = { beat: 0, off: 32, wheelOff: 22, pan: -0.6, wheelPan: 0.8, speed: 8.6, approach: 5 }
  const whistles = [], chuffs = []
  let now = 0
  sound.event = (name, level, pan, pitch) => {
    if (name === 'whistle') whistles.push({ now, pan, pitch })
    if (name === 'chuff') chuffs.push(pan)
  }
  function run(seconds, train) {
    const end = now + seconds
    for (; now < end; now += 0.125) {
      if (train) train.beat += 0.55
      sound.update(0, 0, true, 0.125, { train })
    }
  }
  run(200, null)
  assert.deepEqual(whistles, [])
  run(405, train)
  assert.equal(whistles.length, 3)
  assert.ok(whistles[0].now > 208 && whistles[0].pitch > 1)
  assert.ok(whistles.slice(1).every((w, i) => w.now - whistles[i].now >= 135))
  assert.ok(chuffs.length > 1000 && chuffs.every(p => p < 0))
  assert.ok(sound.railBed.position.pan.value > 0)
  assert.ok(sound.whistlePan.pan.value < 0)
  run(0.5, { ...train, pan: 0.92, approach: -5 })
  assert.ok(sound.whistlePan.pan.value > 0)
  run(2, null)
  assert.equal(sound.railBed.gain.gain.value, 0)
})

test('woodland near misses, snow, water and cloth use their own faders', () => {
  const { sound, sources } = record()
  sound.update(46, 0, true, 1 / 60, { brook: 0.51, brookPan: -1, roar: 0.43, roarPan: 1, chute: 1 })
  assert.ok(sound.water[0].position.pan.value > 0 && sound.water[1].position.pan.value < 0)
  assert.equal(sound.sleeve.gain.value, 0)
  assert.equal(sound.sail.gain.value, 1)
  assert.equal(sound.sail.to, sound.bus.canopy)
  assert.equal(sound.board[0].gain.to, sound.bus.snow)
  assert.equal(sound.board[2].gain.to, sound.bus.grind)
  const before = sources.length
  sound.wake(56, 0.9, 1)
  assert.ok(sources.length > before)
  assert.ok([...sound.hits].every(s => sound.groupOf.get(s) === 'trees'))
  const after = sources.length
  sound.setChannel('trees', false)
  sound.wake(50, 0.9, 1)
  sound.brush(52, 0.2, -1)
  assert.equal(sources.length, after)
})

test('all mixer sliders can be heard from pause without waking the world or changing the rider', async () => {
  const { sound, c } = record()
  sound.update(21, 0, true, 1 / 60, { underwater: true, material: 'wood' })
  sound.update(0, 0, false, 0)
  const before = [sound.foot, sound.material, sound.speed, sound.depth.frequency.value]
  sound.recordings.load = () => ({ buffer: { duration: 14 } })
  sound.volume = 0.72
  for (const [id] of channels) {
    sound.setLevel(id, 0.64)
    sound.preview(id)
    await new Promise(resolve => setImmediate(resolve))
    const sample = sound.audition
    assert.equal(sample.id, id)
    assert.ok(sample.hits.size, id)
    assert.equal(sample.gain.gain.value, 0.64 ** 1.65)
    assert.equal(sample.gain.to, sound.master)
    assert.equal(sound.master.gain.value, 0.72 ** 1.65)
    assert.equal(sound.scene.gain.value, 0)
    assert.equal(sound.hits.size, 0)
    assert.equal(sound.on, false)
    for (const src of sample.hits) {
      let node = src.to
      while (node && node !== sample.gain) node = node.to
      assert.equal(node, sample.gain, id)
      assert.equal(sound.groupOf.get(src), id)
    }
    sound.stopPreview()
    assert.equal(sound.master.gain.value, 0)
    assert.equal(sample.gain.gain.value, 0)
    for (const src of sample.hits) assert.ok(src.stopTime <= c.currentTime + 0.05)
  }
  assert.deepEqual([sound.foot, sound.material, sound.speed, sound.depth.frequency.value], before)
})

test('previews follow the faders, ignore late decodes and never stack or escape mute', async () => {
  const { sound, sources } = record({ stereo: false })
  const changes = []
  sound.onPreviewChange = id => changes.push(id)
  let finish
  const ready = new Promise(resolve => { finish = resolve })
  sound.recordings.load = () => ({ ready, buffer: { duration: 14 } })
  sound.preview('music')
  sound.preview('wind')
  const sample = sound.audition, count = sources.length
  finish()
  await new Promise(resolve => setImmediate(resolve))
  for (let i = 1; i <= 60; i++) {
    sound.setLevel('wind', i / 100)
    sound.preview('wind')
  }
  assert.equal(sources.length, count)
  assert.equal(sample.gain.gain.value, 0.6 ** 1.65)
  sound.setLevel('wind', 0)
  assert.equal(sound.audition, null)
  assert.deepEqual(changes, ['music', null, 'wind', null])
  sound.preview('wind')
  assert.equal(sound.audition, null)
  sound.preview('snow')
  sound.enabled = false
  sound.preview('boots')
  assert.equal(sound.audition, null)
  sound.enabled = true
  sound.preview('boots')
  sound.volume = 0
  assert.equal(sound.audition, null)
  assert.equal(sound.master.gain.value, 0)
})

test('a short effect plays once more at the settled level and the title mix fades back in', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { sound, sources } = record()
  sound.update(0, 0, true, 0, { menu: true })
  sound.setLevel('boots', 0.12)
  sound.preview('boots')
  assert.equal(sound.scene.gain.value, 0)
  const count = sources.length
  for (const src of sound.audition.hits) src.onended()
  sound.setLevel('boots', 0.62)
  sound.preview('boots')
  t.mock.timers.tick(75)
  sound.setLevel('boots', 0.83)
  sound.preview('boots')
  t.mock.timers.tick(75)
  assert.equal(sources.length, count)
  t.mock.timers.tick(75)
  assert.ok(sources.length > count)
  assert.equal(sound.audition.gain.gain.value, 0.83 ** 1.65)
  for (const src of sound.audition.hits) src.onended()
  t.mock.timers.tick(200)
  assert.equal(sound.audition, null)
  assert.equal(sound.scene.gain.value, 1)
  sound.preview('snow')
  t.mock.timers.tick(2000)
  assert.equal(sound.audition, null)
})

test('mute drains then suspends, and a quick reversal never leaves the audio thread parked', async t => {
  const { sound, c } = record()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let stopped = 0, resolve
  c.suspend = () => {
    stopped++
    return new Promise(done => { resolve = () => { c.state = 'suspended'; done() } })
  }
  c.resume = () => { c.state = 'running' }
  sound.enabled = false
  t.mock.timers.tick(220)
  sound.enabled = true
  t.mock.timers.tick(400)
  assert.equal(stopped, 0)
  sound.volume = 0
  t.mock.timers.tick(310)
  assert.equal(stopped, 1)
  sound.volume = .75
  resolve()
  await Promise.resolve()
  assert.equal(c.state, 'running')
  sound.enabled = false
  t.mock.timers.tick(310)
  resolve()
  await Promise.resolve()
  assert.equal(c.state, 'suspended')
})

test('bike tyres leave the ground, the freehub keeps ticking and timber rattles only on the deck', () => {
  const { sound, sources } = record()
  const bike = { speed: 12, crank: 3, skid: 0, surface: 'dirt', compress: 0, pedal: 0, brake: 0, air: 0, jumps: 0 }
  const update = () => sound.update(12, 0, true, 1 / 60, { bike })
  update()
  const { tyre, hub, planks } = sound.wheels
  assert.equal(tyre.src.to.to.to, sound.bus.bike)
  assert.ok(tyre.gain.value > 0 && hub.gain.value > 0)
  assert.equal(planks.gain.value, 0)
  const before = sources.length
  bike.surface = 'wood'
  update()
  assert.ok(planks.gain.value > 0)
  assert.equal(sources.length, before)
  bike.air = 0.12
  update()
  assert.equal(planks.gain.value, 0)
  assert.equal(tyre.gain.value, 0)
  assert.ok(hub.gain.value > 0)
  bike.air = 0
  bike.jumps++
  update()
  assert.equal(sound.groupOf.get(sources.at(-1)), 'bike')
  sound.update(0, 0, true, 1 / 60)
  assert.equal(sound.wheels, null)
  assert.ok(hub.src.stopTime < 0.1)
})

function riding() {
  const rig = record({ stereo: false })
  const bike = { speed: 12, crank: 7, skid: 0, surface: 'dirt', compress: 0, pedal: 0, brake: 0, air: 0, jumps: 0 }
  const update = changes => {
    Object.assign(bike, changes)
    rig.c.currentTime += 1 / 60
    rig.sound.update(bike.speed, 0, true, 1 / 60, { bike })
  }
  update()
  return { ...rig, update }
}

test('grass brushes, loose stones tick and brake chatter gives way to tyre scrub without new sources', () => {
  const { sound, sources, update } = riding()
  const { tyre, scrub, hub, planks, gravel, disc } = sound.wheels
  const count = sources.length
  const dirt = tyre.body.frequency.value, grit = gravel.gain.value
  assert.ok(grit > 0)
  assert.equal(scrub.gain.value + disc.gain.value, 0)
  update({ surface: 'grass' })
  assert.ok(tyre.body.frequency.value < dirt && scrub.gain.value > 0)
  assert.equal(gravel.gain.value, 0)
  update({ surface: 'gravel' })
  const loose = gravel.gain.value
  update({ surface: 'rock' })
  assert.ok(tyre.body.frequency.value > dirt && gravel.gain.value > grit && gravel.gain.value < loose)
  assert.equal(scrub.gain.value, 0)
  update({ brake: 1 })
  const chatter = disc.gain.value, rate = disc.src.playbackRate.value
  assert.ok(chatter > 0)
  update({ skid: 1 })
  assert.ok(disc.gain.value < chatter && disc.src.playbackRate.value < rate)
  assert.ok(scrub.gain.value > 0)
  assert.equal(hub.gain.value, 0)
  update({ surface: 'wood', speed: 0 })
  assert.ok([tyre, scrub, hub, planks, gravel, disc].every(p => p.gain.value === 0))
  assert.equal(sources.length, count)
  update({ speed: 12, air: 0.4, surface: 'rock' })
  assert.ok([tyre, scrub, planks, gravel, disc].every(p => p.gain.value === 0))
})

test('fork and rear shock movement change the hiss and impact, with a second knock on a rough landing', () => {
  const { sound, update } = riding()
  const notes = []
  sound.burst = (...args) => notes.push(args)
  update({ forkRate: 4 })
  const fork = sound.wheels.scrub.gain.value
  update({ shockRate: -4 })
  assert.ok(fork > 0 && sound.wheels.scrub.gain.value > fork)
  update({ forkRate: 0, shockRate: 0, jumps: 1, landing: 'Clean', surface: 'grass' })
  const soft = notes.splice(0)
  update({ forkRate: 12, shockRate: 12, jumps: 2, surface: 'rock' })
  const hard = notes.splice(0)
  assert.ok(hard[0][0] > soft[0][0] && hard[2][2] > soft[2][2])
  update({ jumps: 3, landing: 'Sketchy' })
  assert.ok(notes[0][0] > hard[0][0] && notes.at(-1)[4] > hard.at(-1)[4])
  notes.length = 0
  update({})
  update({ jumps: 0 })
  assert.equal(notes.length, 0)
})

test('pause, quick channel and master mutes and dismount retire every bike loop, even before onended', () => {
  const { sound, c, update } = riding()
  const buffer = sound.wheels.hub.src.buffer
  for (const stop of [
    () => sound.update(0, 0, false, 0),
    () => { sound.setChannel('bike', false); sound.setChannel('bike', true) },
    () => { sound.enabled = false; sound.enabled = true },
    () => sound.update(0, 0, true, 1 / 60, { menu: true }),
  ]) {
    const loops = [...sound.hits]
    assert.ok(loops.length && loops.every(s => s.loop && sound.groupOf.get(s) === 'bike'))
    stop()
    assert.ok(loops.every(s => s.stopTime <= c.currentTime + 0.09))
    assert.equal(sound.hits.size, 0)
    update({ pedal: 1 })
    assert.equal(sound.wheels.hub.src.buffer, buffer)
    assert.equal(sound.hits.size, loops.length)
    for (const s of loops) s.onended()
    assert.ok([...sound.hits].every(s => !s.stopTime))
  }
})
