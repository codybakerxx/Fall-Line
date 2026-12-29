import test from 'node:test'
import assert from 'node:assert/strict'
import { HudReadings } from '../src/hud-readings.js'

// Group the same 120 Hz trajectory into different presentation intervals.
// Read the HUD only at the end of each group, as in the live game.
function frames(rate, ticks, advance, draw) {
  const size = 120 / rate
  for (let tick = 0; tick < ticks;) {
    for (let i = 0; i < size; i++) advance(++tick)
    draw(tick)
  }
}

test('the same glide triggers and clears the canopy warning at 30, 60 and 120 fps', () => {
  for (const rate of [30, 60, 120]) {
    const hud = new HudReadings()
    let probes = 0
    const run = {
      mode: 'air', f: {}, x: 0, y: 300, z: 0, yaw: 0,
      get clearance() { assert.fail('high flight should skip the vertical probe') },
      floor() {
        probes++
        return this.f.time <= 4.4 ? 280 : 0
      },
    }
    const transitions = []
    let warning = false
    frames(rate, 600, tick => {
      run.f.time = tick / 120
      hud.step(run, run.y)
    }, tick => {
      if (warning !== hud.warning) transitions.push(tick)
      warning = hud.warning
    })
    // At tick 434 the 25th warning sample has landed. A 30 Hz screen
    // next draws on tick 436. Clear after 24 safe samples at tick 576.
    assert.deepEqual(transitions, [rate === 30 ? 436 : 434, 576])
    assert.equal(probes, 72 + 36 * 6)
  }
})

test('low altitude, opening, a new flight and repeated redraws', () => {
  const hud = new HudReadings()
  const run = { mode: 'air', f: { time: 4 }, y: 200, clearance: 100 }
  for (let i = 0; i < 49; i++) hud.step(run, run.y)
  for (let i = 0; i < 100; i++) assert.equal(hud.warning, false)
  hud.step(run, run.y)
  assert.equal(hud.warning, true)
  run.f.opening = .001
  hud.step(run, run.y)
  assert.equal(hud.warning, false)
  run.f = { time: 1 }
  for (let i = 0; i < 50; i++) hud.step(run, run.y)
  assert.equal(hud.warning, false)
})

test('descent includes short dips between frames and excludes chair travel at every cadence', () => {
  for (const rate of [30, 60, 120]) {
    const hud = new HudReadings()
    const run = { mode: 'board', y: 500 }
    frames(rate, 120, tick => {
      const previous = run.y
      run.y += tick % 2 ? -.125 : .0625
      hud.step(run, previous)
    }, tick => {
      assert.equal(hud.down, Math.ceil(tick / 2) * .125)
    })
    hud.step({ mode: 'chair', y: 450 }, run.y)
    hud.step({ mode: 'board', y: 400 }, 401)
    assert.equal(hud.down, 8.5)
    hud.reset()
    assert.equal(hud.down, 0)
  }
})
