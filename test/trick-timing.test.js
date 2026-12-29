import test from 'node:test'
import assert from 'node:assert/strict'
import { stepCombo } from '../src/board.js'

test('the same two tricks link or score separately regardless of presentation and stalls', () => {
  for (const group of [1, 2, 4, 18]) {
    // Landing on the last tick of a 150 ms stall should grant the entire
    // chaining window. Reaching another trick just after it scores twice.
    for (const gap of [48, 49]) {
      const scores = []
      let combo, tick = 0
      while (tick < 120) {
        for (let i = 0; i < group; i++) {
          tick++
          if (tick === 18 || tick === 18 + gap) {
            combo ??= { names: [], points: 0 }
            combo.names.push('Spin')
            combo.points += 100
            combo.quiet = 0
          }
          if (!combo) continue
          const score = stepCombo(combo, {})
          if (score !== null) {
            scores.push(score)
            combo = null
          }
        }
      }
      assert.deepEqual(scores, gap === 48 ? [250] : [100, 100])
    }
  }
})

test('flight and rail contact restart the quiet interval', () => {
  for (const b of [{ air: .1 }, { rail: {} }]) {
    const combo = { points: 120, names: ['Spin'], quiet: 48 }
    assert.equal(stepCombo(combo, b), null)
    for (let i = 0; i < 48; i++) assert.equal(stepCombo(combo, {}), null)
    assert.equal(stepCombo(combo, {}), 120)
  }
})
