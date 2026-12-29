import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adaptive } from '../src/adaptive.js'

function display() {
  const control = adaptive()
  let time = 0, quality = 1
  const changes = []
  function run(seconds, interval, cpu, gpu, saver = false) {
    let decision
    const stop = time + seconds * 1000
    do {
      time += interval
      decision = control.sample({ interval, cpu, gpu, quality, saver })
      if (quality !== decision.quality) {
        changes.push(time)
        quality = decision.quality
      }
    } while (time < stop)
    return decision
  }
  return { run, changes, reset: control.reset }
}

test('ignore loads and brief stalls, and never lower resolution to fix CPU pressure', () => {
  const { run, changes } = display()
  for (let i = 0; i < 5; i++) {
    run(1, 1000 / 60, 6, 12)
    run(.1, 250, 200, 220)
  }
  assert.equal(run(.6, 35, 7, 30).quality, 1)
  assert.deepEqual(run(10, 35, 29, 8), { quality: 1, economy: true })
  assert.deepEqual(run(12, 1000 / 60, 6, 9), { quality: 1, economy: false })
  assert.equal(changes.length, 0)
})

test('sustained GPU strain steps down with cooldown and recovers more slowly', () => {
  const { run, changes } = display()
  assert.deepEqual(run(18, 32, 7, 28), { quality: .72, economy: true })
  const down = changes.length
  assert.ok(down >= 3)
  assert.ok(changes.slice(1).every((at, i) => at - changes[i] >= 3500))
  const restored = run(12, 1000 / 60, 6, 10)
  assert.equal(restored.economy, false)
  assert.ok(restored.quality > .72 && restored.quality < 1)
  assert.deepEqual(run(70, 1000 / 60, 6, 10), { quality: 1, economy: false })
  assert.ok(changes.slice(down + 1).every((at, i) => at - changes[down + i] >= 6000 - 1e-6))
})

test('without a GPU clock a fixed cadence can trigger only one reversible probe', () => {
  const { run, changes } = display()
  assert.equal(run(3, 1000 / 30, 4, null).quality, .95)
  assert.equal(run(30, 1000 / 30, 4, null).quality, 1)
  assert.equal(changes.length, 2)
  assert.equal(run(10, 1000 / 60, 5, null).economy, false)
  assert.equal(run(10, 34, 24, null).quality, 1)
})

test('saver targets 30 presentations per second and clears the preceding trend', () => {
  const { run, reset } = display()
  run(2, 32, 6, 29)
  assert.deepEqual(run(30, 1000 / 30, 14, 24, true), { quality: 1, economy: true })
  assert.deepEqual(run(.5, 32, 6, 29), { quality: 1, economy: false })
  reset()
  assert.deepEqual(run(2, 32, 6, 29), { quality: 1, economy: false })
  assert.ok(run(9, 50, 11, 42, true).quality < 1)
})

test('persistently slow frames trigger economy while isolated freezes carry no weight', () => {
  const { run } = display()
  assert.equal(run(.4, 140, 7, 132).quality, 1)
  const heavy = run(8, 140, 7, 132)
  assert.equal(heavy.economy, true)
  assert.ok(heavy.quality < .95)
  const cpu = display().run(8, 145, 132, 10)
  assert.deepEqual(cpu, { quality: 1, economy: true })
})

test('a pause, restart or saver toggle cannot lock in an unfinished resolution probe', () => {
  const control = adaptive()
  let quality = 1
  function tick(saver) {
    quality = control.sample({ interval: 1000 / 30, cpu: 4, gpu: null, quality, saver }).quality
  }
  for (let run = 0; run < 6; run++) {
    for (let i = 0; i < 90; i++) tick(false)
    assert.equal(quality, .95)
    if (run % 2) tick(true)
    else quality = control.reset() ?? quality
    assert.equal(quality, 1)
  }
})
