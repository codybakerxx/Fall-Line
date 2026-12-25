import test from 'node:test'
import assert from 'node:assert/strict'
import { launch } from '../src/flight.js'
import { Run } from '../src/run.js'
import { chase } from '../src/view.js'
import * as T from 'three'
import { Course, courses, hang } from '../src/checkpoints.js'
import { ICE } from '../src/hollows.js'
import { planChair } from '../src/slopes.js'
import { fields, frostland, goalOf, redland, starts } from '../src/world.js'
import { ICEFALL, TUNNEL, bore, burrow, land, route, steer } from '../tools/ace.js'
import { formations, places, scenery, world } from './mountain.js'

const { stone, forest, blocked } = await scenery(2)
const dt = 1 / 120,
  inside = (x, z) => world.surface(x, z, -Infinity),
  stick = (r) => ({ x: r.x, y: r.y, z: r.z, yaw: r.yaw, bank: r.f.bank, ahead: r.f.speed, climb: r.f.vy, clearance: r.clearance })

test('the winter side keeps to itself', () => {
  for (let x = -5100; x < 5100; x += 170)
    for (let z = -6800; z < 3300; z += 170) assert.ok(frostland(x, z) * redland(x, z) === 0)
  assert.equal(goalOf(starts.find((s) => s.name === 'North Icefall')), fields[2])
  assert.ok(Math.abs(world.height(fields[2].x, fields[2].z) - fields[2].level) < 1.2)
})

test('under the roof of a tunnel he stands on its floor, over it on the snow', () => {
  let roofed = 0
  for (const line of Object.values(places.tunnels))
    for (const [x, z, floor, , tall] of line.slice(1, -1)) {
      if (!world.hollows.roofed(x, z) || places.columns.some(([a, b, r]) => Math.hypot(a - x, b - z) < r + 9)) continue
      roofed++
      const top = world.top(x, z)
      assert.ok(Math.abs(world.surface(x, z, floor + 5) - floor) < 3, 'floor at ' + [x, z])
      assert.equal(world.surface(x, z, top + 1), top)
      assert.equal(world.height(x, z), top)
      assert.ok(!world.buried(x, floor + tall * 0.4, z), 'shut at ' + [x, z])
      assert.ok(world.buried(x, top - 3, z), 'no roof at ' + [x, z])
      assert.ok(top - floor - world.hollows.room(x, z) > 3, 'thin roof at ' + [x, z])
    }
  assert.ok(roofed > 150, 'only ' + roofed)
  // Away from the ice nothing has changed.
  assert.equal(world.surface(0, -400, -Infinity), world.top(0, -400))
  assert.ok(!world.buried(0, world.top(0, -400) - 5, -400))
})

test('it falls steeper than he can glide all the way, and the glacier is never plain', () => {
  // The best he can do is about 2.65 metres forward for one down.
  for (const x of [-3900, -3350])
    for (let z = 1050; z > -3900; z -= 550) assert.ok((world.top(x, z) - world.top(x, z - 550)) / 550 > 0.38, 'too flat at ' + [x, z])
  assert.ok((world.top(-3870, 1050) - world.top(-3870, -3050)) / 4100 > 0.62)
  // Take away the general slope: what is left has to go up and down.
  let plain = 0,
    all = 0
  for (let z = 800; z > -2950; z -= 60)
    for (let x = -4080; x <= -3660; x += 60) {
      const ring = Array.from({ length: 12 }, (_, i) => [Math.cos((i / 12) * 6.283), Math.sin((i / 12) * 6.283)]),
        [a, b] = [120, -120].map((d) => world.top(x, z + d)),
        [c, d] = [120, -120].map((e) => world.top(x + e, z)),
        rough = ring.map(([u, v]) => world.top(x + 120 * u, z + 120 * v) - (a + b + c + d) / 4 - (u * (c - d) + v * (a - b)) / 2)
      all++
      if (Math.max(...rough) - Math.min(...rough) < 9) plain++
    }
  assert.ok(plain / all < 0.25, 'plain in ' + plain + ' of ' + all)
})

test('crevasses come in every width, from a wingspan and a bit to twenty metres', () => {
  const wide = []
  for (let z = ICE.z + 40; z < 700; z += 9)
    for (let x = ICE.x + 40, from = null; x < ICE.x + ICE.nx - 40; x += 0.5) {
      const open = world.hollows.room(x, z) === Infinity && world.hollows.depth(x, z) > 8
      if (open && from === null) from = x
      if (!open && from !== null) {
        wide.push(x - from)
        from = null
      }
    }
  assert.ok(wide.some((w) => w > 2 && w < 6) && wide.some((w) => w > 9 && w < 14) && wide.some((w) => w > 17))
})

// Dive in at the mouth and follow the tunnels by name.
function tunnel(names, speed) {
  const line = bore(places.tunnels, names),
    [x, z, floor] = line[0],
    yaw = Math.atan2(line[2][0] - x, z - line[2][1]),
    r = new Run(world, blocked, stone.thread),
    memory = {}
  Object.assign(r, { x: x - Math.sin(yaw) * 60, z: z + Math.cos(yaw) * 60, yaw, mode: 'air' })
  r.y = Math.max(floor + 42, world.height(r.x, r.z) + 14)
  r.f = Object.assign(launch(speed), { yaw, time: 5, flight: 1, spread: 1, vy: -speed / 2.3 })
  for (let i = 0; i < 90 * 120 && r.mode === 'air' && (memory.i ?? 0) < line.length - 1; i++) {
    const [turn, forward] = burrow(stick(r), line, memory, places.columns)
    r.step(dt, { turn, forward })
  }
  return r
}
test('every way through the ice can be flown, wherever the tunnels split', () => {
  const ways = [
    ['throat', 'west', 'long', 'trunk', 'left'],
    ['throat', 'west', 'long', 'trunk', 'right', 'tail'],
    ['throat', 'east', 'cross', 'trunk', 'right', 'side'],
    ['throat', 'east', 'spill'],
  ]
  assert.equal(new Set(ways.flat()).size, Object.keys(places.tunnels).length)
  for (const names of ways)
    for (const speed of [42, 55]) {
      const r = tunnel(names, speed)
      assert.equal(r.mode, 'air', names.join(' > ') + ': ' + r.reason + ' at ' + [r.x, r.y, r.z].map(Math.round))
    }
})

test('under the ice the camera stays in the tunnel, wherever he looks', () => {
  const camera = new T.PerspectiveCamera(),
    pivot = new T.Vector3()
  let looked = 0
  for (const line of Object.values(places.tunnels))
    for (const [x, z] of line) {
      const y = inside(x, z) + 1.5
      if (!world.within(x, y, z) || world.cramped(x, y, z)) continue
      for (let k = 0; k < 24; k++) {
        chase(camera, pivot.set(x, y, z), k * 0.7, -1.2 + (k % 6) * 0.45, 5 + (k % 3) * 3, (a, b) => world.surface(a, b, y), world.cramped)
        const { x: a, y: b, z: c } = camera.position
        assert.ok(!world.frozen(a, b, c), 'in the ice at ' + [a, b, c])
        assert.ok(b < world.top(a, c) - 0.5 || !world.hollows.roofed(a, c), 'over the roof at ' + [a, b, c])
        looked++
      }
    }
  assert.ok(looked > 1000, looked + ' views')
})
test('he can walk in the tunnels, and a wall or a column stops him', () => {
  const r = new Run(world, blocked),
    hall = starts.find((s) => s.inside)
  r.reset(hall)
  assert.ok(world.top(r.x, r.z) - r.y > 30, 'not under the ice')
  for (let i = 0; i < 12 * 120; i++) r.step(dt, { forward: 1 })
  assert.equal(r.mode, 'walk')
  assert.ok(Math.hypot(r.x - hall.x, r.z - hall.z) > 25)
  assert.ok(Math.abs(r.y - 0.96 - inside(r.x, r.z)) < 0.05)
  r.reset(hall)
  r.yaw = r.rig = Math.PI / 2
  for (let i = 0; i < 20 * 120; i++) r.step(dt, { forward: 1 })
  assert.ok(r.y < world.top(r.x, r.z) - 20 && Math.abs(r.x - hall.x) < 45, 'through the wall')
})

function fly(def, legs) {
  const gates = def.gates.map((g) => hang(g, stone.arches, stone.solid, world.height, inside)),
    r = new Run(world, blocked, stone.thread),
    c = new Course(def, gates),
    goal = fields[def.goal]
  gates.forEach((g, i) => {
    assert.ok(!blocked(g.x, g.y, g.z) && g.y > inside(g.x, g.z) + 2 && g.r >= 4, g.name)
    assert.ok(!i || g.y < gates[i - 1].y, g.name + ' is above the one before')
  })
  r.reset(def.start)
  for (let i = 0; i < 900 && !r.ready; i++) r.step(dt, { forward: 1 })
  r.action()
  let k = 0,
    memory = {}
  for (let i = 0; i < 26000 && r.mode === 'air'; i++) {
    const near = Math.hypot(r.x - goal.x, r.z - goal.z)
    if (r.f.time > 8 && !r.f.opening && near < 420 && r.clearance < 210) r.action()
    const s = stick(r),
      { way, line } = legs[k],
      [turn, forward] = r.f.opening ? land(s, goal) : line ? burrow(s, line, memory, places.columns) : steer(s, way, (x, z) => world.surface(x, z, r.y), memory)
    const done = line ? memory.i >= line.length - 3 : memory.i >= way.length - 1 && Math.hypot(r.x - way.at(-1).at[0], r.z - way.at(-1).at[1]) < 30
    if (done && k < legs.length - 1) {
      k++
      memory = {}
    }
    const from = [r.x, r.y, r.z]
    r.step(dt, { turn, forward })
    if (r.mode === 'air') c.step(dt, from, r)
  }
  assert.equal(c.made, def.gates.length, JSON.stringify(c.marks) + [r.x, r.y, r.z] + r.reason)
  assert.equal(r.mode, 'landed', r.reason)
  assert.ok(Math.hypot(r.x - goal.x, r.z - goal.z) < 60)
  return r
}
const run = (name) => courses.find((c) => c.name === name)
test('the blue tunnel can be flown clean from the crest to the snow field', () => {
  fly(run('The blue tunnel'), [{ way: route(formations, TUNNEL.before, 1.5) }, { line: bore(places.tunnels, TUNNEL.through) }, { way: route(formations, TUNNEL.after) }])
})
test('so can the icefall', () => {
  assert.ok(fly(run('Icefall'), [{ way: route(formations, ICEFALL, 1.4) }]).threaded.length >= 5)
})

test('the ski runs are clear and fall all the way', () => {
  for (const { name, points, half } of places.pistes) {
    for (const [i, [x, z]] of points.entries()) {
      const y = world.height(x, z)
      if (i > 6 && i < points.length - 12) assert.ok(y < world.height(...points[i - 6]) + 0.5, name + ' climbs at ' + [x, z])
      for (const e of [-0.35, 0, 0.35]) assert.ok(!blocked(x + e * half, world.height(x + e * half, z) + 1.2, z), name + ' is blocked at ' + [x, z])
    }
  }
})

test('both chairlifts clear the snow and the trees, and their chairs keep their distance', () => {
  assert.equal(places.lifts.length, 2)
  for (const line of places.lifts) {
    const lift = planChair(line, world.height),
      at = (k, t) => ({ ...lift.chair(k, t) })
    assert.ok(lift.count > 90)
    for (let t = 0; t < 1400; t += 6.1) {
      const c = at(3, t),
        s = (c.x - lift.x0) * lift.ux + (c.z - lift.z0) * lift.uz
      if (s < 40 || s > lift.L - 40) continue
      assert.ok(c.y - 3.4 - world.height(c.x, c.z) > 2.5, 'skis in the snow at ' + s)
      assert.ok(!forest.collide(c.x, c.y - 2, c.z), 'a chair in a tree at ' + [c.x, c.z].map(Math.round))
    }
    for (let k = 0; k < lift.count; k++) {
      const a = at(k, 77),
        b = at((k + 1) % lift.count, 77)
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 36)
    }
    const m = lift.masts[4]
    assert.ok(lift.collide(m.x, m.y - 4, m.z) && !lift.collide(m.x + 5, m.y - 4, m.z))
  }
})
