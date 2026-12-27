import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { floatLine, girth, outline, perch, planAloft } from '../src/aloft.js'
import { planBackcountry } from '../src/backcountry.js'
import { Line } from '../src/railway.js'
import { addRivers, planRiver } from '../src/river.js'
import { Solids } from '../src/solids.js'
import { starts } from '../src/world.js'
import { places, scenery, world } from './mountain.js'

const { high } = places,
  { blocked, stone } = await scenery(2)

test('the rivers of the Fourteeners run downhill between their banks', () => {
  assert.ok(high.creeks.length > 20)
  let falls = 0,
    under = 0
  for (const points of high.creeks) {
    const { p, skin, lie, run, index, falls: own } = planRiver(points, world, stone.all.filter((o) => Math.hypot(o.x - points[0][0], o.z - points[0][1]) < 400)),
      n = p.length / 27
    falls += own.length
    assert.ok([p, skin, lie, run].every((q) => q.every(Number.isFinite)))
    assert.ok(Math.max(...index) < p.length / 3)
    for (let i = 1; i < n; i++) {
      const [a, b] = [i - 1, i].map((q) => p[(q * 9 + 4) * 3 + 1])
      // It wells up at the spring.
      if (i > 2) assert.ok(b <= a + 0.25, 'water runs uphill')
      // Midstream it covers its bed, and only a fall hangs clear of the rock.
      const at = (i * 9 + 4) * 3,
        deep = p[at + 1] - world.height(p[at], p[at + 2]),
        steep = Math.max(...[-2, -1, 0, 1, 2].map((d) => skin[(Math.min(n - 1, Math.max(0, i + d)) * 9 + 4) * 4 + 2]))
      if (i < 4 || i > n - 5) continue
      if (deep < -1.2) under++
      if (steep < 0.8) assert.ok(deep < 7, 'water ' + deep.toFixed(1) + ' m over the bed at ' + p[at].toFixed() + ' ' + p[at + 2].toFixed())
      assert.ok(deep < 60, 'water in the air at ' + p[at].toFixed() + ' ' + p[at + 2].toFixed())
    }
  }
  assert.ok(under < 8, under + ' stretches lie under the ground')
  assert.ok(falls > 60, falls + ' falls')
})
test('the balloon fall and camera find the visible river above its bed, even on a steep step', () => {
  const { surface } = addRivers(new Scene(), world, high.creeks)
  // Measured from the rendered triangles at the basket crash and at the uphill camera.
  for (const [x, z, level] of [[104.803, 4447.624, 2703.556], [102.238, 4446.318, 2706.275]]) {
    assert.ok(Math.abs(surface(x, z) - level) < 0.02)
    assert.ok(surface(x, z) > world.height(x, z) + 1)
  }
  assert.equal(surface(125.48, 4325.13), 0)
})
test('the railway is one gentle line, clear of rock, and high over the falls', () => {
  const line = new Line(high.rail)
  assert.ok(line.length > 2000)
  let trestle = 0,
    last = null
  for (let s = 0; s < line.length; s += 2) {
    const o = line.at(s)
    if (o.gap) trestle = Math.max(trestle, o.y - world.height(o.x, o.z))
    if (last) {
      const turn = Math.abs(Math.atan2(Math.sin(o.yaw - last.yaw), Math.cos(o.yaw - last.yaw)))
      assert.ok(turn < 0.12, 'a kink at ' + s)
      assert.ok(Math.abs(o.y - last.y) < 0.1, 'too steep at ' + s)
    }
    // Room for an engine, from the rails to its stack.
    if (!o.under) for (const up of [1.5, 3.4]) assert.ok(!stone.collide(o.x, o.y + up, o.z), 'rock on the line at ' + s)
    last = o
  }
  assert.ok(trestle > 45, 'the trestle is only ' + trestle.toFixed() + ' m high')
})
test('he can walk over both swing bridges', () => {
  const built = new Solids(),
    { spans } = planBackcountry(places, world, built)
  assert.equal(spans.length, 2)
  for (const { at, long } of spans) {
    assert.ok(long > 40)
    let lowest = 1e9
    for (let t = 0; t <= 1; t += 0.5 / long) {
      const p = at(t),
        feet = built.level(p.x, p.z, p.y + 0.5)
      assert.ok(Math.abs(feet - p.y) < 0.2, 'no plank under his feet at ' + t.toFixed(2))
      assert.ok(!built.hit(p.x, feet + 0.96, p.z), 'something in the way at ' + t.toFixed(2))
      if (t > 0.1 && t < 0.9) lowest = Math.min(lowest, feet - world.height(p.x, p.z))
    }
    assert.ok(lowest > 0.4, 'the deck touches the ground')
  }
})
test('the balloon has a floor to stand on and an envelope to stay clear of', () => {
  assert.equal(perch, starts.find((s) => s.name === 'Balloon'))
  const built = new Solids()
  planAloft(built)
  assert.ok(Math.abs(built.level(perch.x, perch.z, Infinity) - perch.altitude) < 0.01)
  assert.ok(outline.every(([r, y], i) => r > 0 && (!i || y > outline[i - 1][1])))
  assert.ok(girth(15.6) > 8 && girth(2) === 0 && girth(30) === 0)
})
test('the rafts float on the river, never under it', () => {
  const middles = high.creeks.map((points) => {
    const { p } = planRiver(points, world)
    return points.map((_, i) => [0, 2, 1].map((j) => p[(i * 9 + 4) * 3 + j]))
  })
  const line = floatLine(middles)
  assert.ok(line.length > 700)
  let y = Infinity
  for (let s = 0; s < line.length; s += 1) {
    const q = line.at(s)
    assert.ok(q[2] <= y + 0.4 && q.every(Number.isFinite))
    y = q[2]
  }
})
