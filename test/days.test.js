import test from 'node:test'
import assert from 'node:assert/strict'
import { lightAt, sunlit, times } from '../src/daylight.js'
import { sun } from '../src/air.js'
import { runBook, steepColour } from '../src/runs.js'
import { riverAt } from '../src/valley.js'
import { places, world } from './mountain.js'

test('the light of the day the mountain was painted with is untouched', () => {
  const day = lightAt(times[0][2])
  assert.ok(day.late < 1e-9 && day.night < 1e-9)
  const at = [0.6545, 0.6595, -0.3697]
  day.dir.forEach((v, i) => assert.ok(Math.abs(v - at[i]) < 0.004, day.dir.join()))
})
test('through a whole day the light never jumps, and never comes from below', () => {
  let was = lightAt(0)
  for (let h = 0.01; h <= 24; h += 0.01) {
    const now = lightAt(h)
    assert.ok(now.dir[1] > 0, 'from below at ' + h)
    for (const k of ['direct', 'sky', 'zenith', 'low', 'lit']) now[k].forEach((v, i) => assert.ok(Math.abs(v - was[k][i]) < 0.06, k + ' jumps at ' + h.toFixed(2)))
    // Sun and moon trade places only while neither gives any light.
    const turned = Math.acos(Math.min(1, now.dir.reduce((s, v, i) => s + v * was.dir[i], 0)))
    if (turned > 0.02) assert.ok(Math.max(...now.direct, ...was.direct) < 0.04, 'the light jumps across the sky at ' + h.toFixed(2))
    was = now
  }
})
test('a low sun leaves the foot of a wall in the shade and lights its top', () => {
  const kept = sun.clone(),
    wall = (x) => (x > 100 ? 200 : 0)
  sun.set(0.95, 0.3, 0).normalize()
  assert.ok(sunlit(wall, 60, 1, 0) < 0.05)
  assert.ok(sunlit(wall, 120, 201, 0) > 0.95)
  assert.ok(sunlit(wall, -900, 1, 0) > 0.9)
  sun.copy(kept)
})
test('the book of runs: downhill, as long as the land says, and it knows where he is', () => {
  const book = runBook(places, world.height)
  assert.equal(book.runs.length, 20)
  assert.equal(book.runs.filter((r) => r.glade).length, 2)
  assert.ok(book.lifts.length === 2 && book.lifts.every((l) => l.rise > 500))
  for (const r of book.runs) {
    assert.ok(r.drop > 40, r.name + ' drops ' + r.drop)
    assert.ok(r.length >= Math.hypot(r.points[0][0] - r.points.at(-1)[0], r.points[0][2] - r.points.at(-1)[2]) - 1, r.name)
    assert.ok(r.steepest > 8 && r.steepest < 60, r.name + ' ' + r.steepest)
  }
  const long = book.runs.find((r) => r.name === 'Long Run'),
    [x, , z] = long.points[30]
  assert.equal(book.under(x, z).name, 'Long Run')
  assert.equal(book.under(0, 0), null)
  assert.ok(steepColour(8)[1] > steepColour(40)[1])
})
test('the river in the valley runs on from the one on the detailed map, downhill', () => {
  let last = Infinity
  for (let z = 8700; z < 16000; z += 900) {
    const h = world.height(riverAt(z), z)
    assert.ok(h < last + 14, 'uphill at ' + z + ': ' + h + ' after ' + last)
    last = h
  }
})
