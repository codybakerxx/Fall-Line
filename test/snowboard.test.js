import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { Ride, fresh, railSweep, snowOf } from '../src/board.js'
import { bufferTurn, readTurn } from '../src/snowtouch.js'
import { Pad } from '../src/view.js'
import { planPark, lines } from '../src/park.js'
import { follow, unpack } from '../src/riders.js'
import { planChair, planCrew } from '../src/slopes.js'
import { Run } from '../src/run.js'
import { starts } from '../src/world.js'
import { places, scenery, world } from './mountain.js'

const { blocked, forest, stone, built, plan } = await scenery(2),
  park = planPark(places, world.base),
  loose = snowOf(places, world),
  ride = new Ride({ ground: park.top, powder: loose, park, blocked }),
  dt = 1 / 120
const down = (a) => [Math.sin(a), -Math.cos(a)]
// Somebody on a slope as plain as a roof, 25 degrees, falling away to -z.
const roof = (soft = 0) => new Ride({ ground: (x, z) => 1000 + z * 0.466, powder: () => soft, park: null, blocked: () => false })
const rider = (r, { x = 0, z = 0, yaw = 0, v = 0 } = {}) => {
  const o = { x, z, y: r.ground(x, z), yaw, b: fresh(yaw) }
  const [a, c] = down(yaw)
  // Along the snow, not straight out into the air.
  const fall = (r.ground(x + a, z + c) - r.ground(x - a, z - c)) / 2,
    k = v / Math.hypot(1, fall)
  Object.assign(o.b, { vx: a * k, vy: fall * k, vz: c * k })
  return o
}
const speed = (o) => Math.hypot(o.b.vx, o.b.vy, o.b.vz)
const go = (r, o, seconds, stick = {}, each) => {
  const said = []
  for (let i = 0; i < seconds / dt; i++) {
    const what = r.step(o, dt, typeof stick === 'function' ? stick(o, i * dt) : stick)
    if (what) said.push(what)
    if (each?.(o, what)) break
  }
  return said
}

test('straight down he picks up speed until the air holds him, and powder is slower', () => {
  const hard = roof(0),
    deep = roof(1),
    a = rider(hard, { v: 2 }),
    b = rider(deep, { v: 2 })
  go(hard, a, 30)
  go(deep, b, 30)
  assert.ok(speed(a) * 3.6 > 55 && speed(a) * 3.6 < 95, speed(a) * 3.6 + ' km/h')
  assert.ok(speed(b) < speed(a) - 2)
  // The deck stays in sight: on top of the snow at speed, hardly in it when he stands.
  assert.ok(b.b.sink < 0.01 && a.b.sink === 0)
  const c = rider(deep, { yaw: Math.PI / 2 })
  go(deep, c, 6, { y: -1 })
  assert.ok(c.b.sink > 0.02 && c.b.sink < 0.07, 'he stands ' + c.b.sink + ' deep')
})

test('leaning carves him round, and braking brings him to a stand that holds', () => {
  const r = roof(0),
    o = rider(r, { v: 12 })
  go(r, o, 1.2, { x: 1 })
  assert.ok(o.b.vx > 5, 'no turn to the right')
  assert.ok(speed(o) > 7, 'a carve is not a brake')
  go(r, o, 1.9, { x: -1 })
  assert.ok(o.b.vx < 0, 'no turn back')
  go(r, o, 7, { y: -1 })
  assert.ok(speed(o) < 0.05, 'still moving at ' + speed(o))
  const { x, z } = o
  go(r, o, 5)
  assert.ok(Math.hypot(o.x - x, o.z - z) < 0.3, 'he slides away while standing')
})

test('a turn ends when he lets go of the stick, at any speed and on any snow', () => {
  for (const soft of [0, 1])
    for (const v of [6, 11, 18])
      for (const x of [-1, -0.4, 0.4, 1]) {
        const r = roof(soft),
          o = rider(r, { v }),
          way = () => Math.atan2(o.b.vx, -o.b.vz)
        go(r, o, 0.9, { x }, () => {
          assert.ok(Math.abs(o.b.slip) < 0.36, 'the board runs ahead of him by ' + o.b.slip)
        })
        const turned = way()
        assert.ok(turned * x > 0.1 * Math.abs(x), 'he does not answer')
        let more = 0
        go(r, o, 1, {}, () => void (more = Math.max(more, (way() - turned) * Math.sign(x))))
        assert.ok(more < 0.26, `${x} at ${v} m/s: ${more} more after letting go`)
      }
})

test('a stick held over a bump is no trick, one pushed in the air is', () => {
  const j = tables[1]
  for (const held of [{ x: 0.9 }, { y: 1 }, { y: 0.25 }, { x: -0.8, y: 0.9 }]) {
    // Start the carve on snow. Applying the very first input one frame
    // *after* takeoff is a deliberate spin, even on a natural lip.
    const a = launch(j, false, () => held, held)
    assert.equal(a.said.at(-1) === 'land' || a.said.includes('land'), true, a.said.join())
    assert.deepEqual(a.best.parts, ['Straight air'], JSON.stringify(held))
  }
  // Wound up and let go, the lean carries on as a spin.
  const r = roof(0),
    o = rider(r, { v: 9 })
  let most = 0
  go(r, o, 0.9, (_, t) => ({ jump: t < 0.5, x: 1 }), () => void (most = Math.max(most, Math.abs(o.b.spin))))
  assert.ok(most > 1.2, 'wound up for nothing: ' + most)
})

test('the longer his knees are wound up the higher he goes, and he comes down on his feet', () => {
  const r = roof(0),
    tall = [0.06, 0.45].map((hold) => {
      const o = rider(r, { v: 9 }),
        said = go(r, o, 3, (_, t) => ({ jump: t < hold }))
      assert.deepEqual(said, ['air', 'land'])
      return o.b.done.air
    })
  assert.ok(tall[1] > tall[0] * 1.2, tall.join())
})

// Off the lip of a table at the speed the run-in gives him.
const tables = park.pieces.filter((p) => p.jump && !p.big && !p.pro)
function launch(j, hold, air, approach) {
  const o = rider(ride, { x: j.x, z: j.z + 46, v: 14 })
  let best = null
  const said = go(
    ride,
    o,
    12,
    (q) => (q.b.air ? air?.(q) ?? {} : approach && q.z - j.z < 2.5 ? approach : { x: Math.max(-1, Math.min(1, (j.x - q.x) * 0.4 - q.yaw * 2.4)), jump: hold && q.z - j.z < 9 && q.z - j.z > 0.9 }),
    (q, what) => {
      if (q.b.done && (!best || q.b.done.air > best.air)) best = { ...q.b.done, parts: q.b.parts.map((p) => p.name) }
      if (q.b.done) (q.b.done = null), (q.b.parts = [])
      return q.z < j.z - 67 || (what && !['air', 'land', 'rail', 'off'].includes(what))
    },
  )
  return { best, said, o }
}
test('every table throws him over its deck, and a pop makes more of it', () => {
  assert.deepEqual(tables.map((j) => j.size), ['S', 'M', 'L', 'XL', 'XL'])
  for (const j of tables) {
    const a = launch(j, false),
      b = launch(j, true)
    assert.ok(a.best.air > 0.9, j.size + ' ' + a.best.air)
    assert.ok(b.best.air > a.best.air - 0.02 && b.best.air > 1.2, j.size + ' popped ' + b.best.air)
    for (const q of [a, b]) assert.ok(q.said.every((w) => ['air', 'land', 'rail', 'off'].includes(w)), j.size + ' ' + q.said.at(-1))
  }
})

test('he can spin, somersault and grab, and is told what it was', () => {
  const L = tables[2]
  const spin = launch(L, true, (q) => (q.b.air < 0.05 ? {} : Math.abs(q.b.spin) < 3.4 ? { x: 1 } : Math.abs(q.b.spin) < 5.6 ? { grab: true } : {}))
  assert.match(spin.best.parts.join(), /(Backside 360|Backside 540).*Indy/)
  // The stick says where his hand goes, and he can change it on the way.
  const swap = launch(L, true, (q) => (q.b.air < 0.15 ? {} : q.b.air < 0.6 ? { grab: true, x: 1 } : q.b.air < 1.05 ? { grab: true, y: -1 } : {}))
  assert.match(swap.best.parts.join(), /Melon to Tail grab/)
  const flip = launch(L, true, (q) => (q.b.air > 0.05 && q.b.flip < 5.2 ? { y: -1 } : {}))
  assert.match(flip.best.parts.join(), /Backflip/)
  const slow = launch(L, true, () => ({ y: -0.5 }))
  assert.match(slow.best.parts.join(), /Backflip/)
  // A half pull now requests a slower flip. Test a genuine upside-down
  // contact separately, with no time left to open up.
  const bad = launch(tables[1], false, (q) => {
    if (q.b.left != null && q.b.left < 0.025) q.b.flip = Math.PI
  })
  assert.equal(bad.said.at(-1), 'Landed on his head')
})

test('every bar can be ridden from one end to the other', () => {
  assert.ok(new Set(park.rails.map((r) => r.name)).size >= 10)
  for (const bar of park.rails) {
    const a = park.on(bar, 0),
      b = park.on(bar, 1.5),
      yaw = Math.atan2(b.x - a.x, a.z - b.z),
      [dx, dz] = down(yaw)
    const o = rider(ride, { x: a.x - dx * 7, z: a.z - dz * 7, yaw, v: 8.5 })
    let far = 0
    const said = go(
      ride,
      o,
      6,
      (q) => {
        const off = (q.x - a.x) * -dz + (q.z - a.z) * dx
        return q.b.rail || q.b.air ? {} : { x: Math.max(-1, Math.min(1, -off * 1.2 - (q.yaw - yaw) * 3)) }
      },
      (q, what) => {
        if (q.b.rail === bar) far = Math.max(far, q.b.s)
        return what === 'off' || (what && !['air', 'land', 'rail'].includes(what))
      },
    )
    assert.ok(said.includes('rail'), bar.name + ' at ' + [bar.x, bar.z].map(Math.round) + ': ' + said)
    assert.ok(far > bar.long * 0.8, bar.name + ' slid only ' + far.toFixed(1) + ' of ' + bar.long.toFixed(1))
  }
})

test('up on a rail the stick turns the board across it', () => {
  const bar = park.rails.find((r) => r.name === 'Double rail'),
    a = park.on(bar, 1),
    b = park.on(bar, 2),
    yaw = Math.atan2(b.x - a.x, a.z - b.z),
    o = rider(ride, { x: a.x, z: a.z, yaw, v: 8 })
  Object.assign(o, { y: a.y + 0.2 })
  Object.assign(o.b, { air: 0.3, start: [o.x, o.y, o.z], base: yaw, tilt: [0, 1, 0], vy: -1 })
  go(ride, o, 0.65, (q) => ({ x: q.b.rail ? 1 : 0 }), (q, w) => w === 'off')
  assert.ok(o.b.rail, 'missed it')
  assert.ok(Math.abs(Math.sin(o.yaw - yaw)) > 0.8, 'not across it')
})

test('the snow is loose everywhere but on the runs and in the park', () => {
  for (const p of places.pistes) for (const [x, z] of p.points.slice(4, -4)) assert.ok(loose(x, z) < 0.05, p.name)
  assert.ok(loose(...places.park.points[0]) < 0.05)
  for (const p of places.powder) {
    const [x, z] = p.points[p.points.length >> 1]
    assert.ok(loose(x, z) > 0.9, p.name)
  }
  assert.equal(loose(0, -400), 0)
})

const table = JSON.parse(await readFile(new URL('../public/world/riders.json', import.meta.url), 'utf8')),
  crew = unpack(gunzipSync(await readFile(new URL('../public/world/riders.bin', import.meta.url))), table, park)
test('park traffic follows its own feature and can yield the selected course', () => {
  for (const low of [true, false]) {
    const people = planCrew(crew, low)
    for (const [key, count] of [['jumps', 3], ['rails', 2], ['pipe', 1]]) {
      const group = people.filter(p => p.l.course === key)
      assert.equal(new Set(group.map(p => p.l)).size, count)
      assert.ok(group.every(p => !p.aside), 'offset gear would miss the ' + key + ' line')
      assert.ok(people.some(p => p.l.course && p.l.course !== key))
    }
    assert.ok(people.some(p => !p.l.course && p.aside))
  }
})
test('the others ride on this very snow, down to the end, and not through trees', () => {
  assert.ok(crew.lines.length > 25)
  const o = {}
  for (const l of crew.lines) {
    let hit = 0,
      top = -Infinity
    for (let t = 0; t < l.n / crew.rate; t += 1.7) {
      follow(crew, l, t, o)
      const over = o.y - park.top(o.x, o.z)
      assert.ok(over > -0.5 && over < 12, l.name + ' is ' + over.toFixed(1) + ' off the snow at ' + t)
      if (forest.collide(o.x, o.y + 1, o.z) || stone.collide(o.x, o.y + 1, o.z) || built.collide(o.x, o.y + 1, o.z)) hit++
      top = Math.max(top, o.y)
    }
    assert.equal(hit, 0, l.name + ' goes through something')
    follow(crew, l, l.n, o)
    assert.ok(top - o.y > 70, l.name + ' gets nowhere')
  }
})

function him(name) {
  const r = new Run(world, blocked)
  r.deck = (x, z, feet) => Math.max(built.level(x, z, feet), park.over(x, z) > 0.04 ? world.height(x, z) + park.over(x, z) : -Infinity)
  r.ride = ride
  r.reset(starts.find((s) => s.name === name))
  return r
}
test('he starts on the board where the start says so, and takes it off when he stands', () => {
  for (const s of starts.filter((q) => q.board)) {
    const r = him(s.name)
    if (r.mode === 'walk') assert.ok(r.strapIn(), s.name)
    assert.equal(r.mode, 'board', s.name)
    for (let i = 0; i < 6 * 120; i++) r.step(dt, { turn: 0, forward: i < 240 ? 0.5 : 0 })
    assert.equal(r.mode, 'board', s.name + ': ' + r.reason)
    assert.ok(r.speed > 2, s.name + ' is flat')
    for (let i = 0; i < 9 * 120; i++) r.step(dt, { turn: 0, forward: -1 })
    assert.ok(r.stepOff(), 'cannot get off at ' + s.name + ', ' + r.speed)
    assert.equal(r.mode, 'walk')
  }
})

test('the lift takes him from the village to the lodge and from the lodge to the top', () => {
  const [a, b] = places.lifts.map((l) => planChair(l, world.height)),
    r = him('Ski village')
  assert.ok(Math.hypot(r.x - a.x0, r.z - a.z0) < 40, 'the village is not at the lift')
  let time = 100
  for (const lift of [a, b]) {
    const low = r.y,
      { k, wait } = lift.next(time)
    time += wait
    r.sitDown(lift, k)
    let done = false
    for (let i = 0; i < 900 && !done; i++) done = r.carriedUp((time += 1))
    assert.ok(done, 'never got to the top')
    r.jumpDown()
    assert.ok(r.y > low + 500, 'only ' + (r.y - low) + ' m up')
    assert.ok(Math.hypot(r.x - lift.x1, r.z - lift.z1) < 30)
    for (let i = 0; i < 240; i++) r.step(dt, { forward: 0 })
    assert.ok(['walk', 'board'].includes(r.mode), r.mode)
  }
  // The second one starts within sight of where the first one ends.
  assert.ok(Math.hypot(a.x1 - b.x0, a.z1 - b.z0) < 90)
})

test('the lodge can be walked through, from the terrace to the gallery', async () => {
  const { furnishLodge, FLIGHT, GALLERY } = await import('../src/lodge.js'),
    { homes, doors } = plan.village,
    H = homes.at(-1),
    { site, glow, ...bare } = H,
    room = furnishLodge(structuredClone(bare))
  assert.ok(H.grand)
  for (const part of [room.solid, room.clear]) for (const k of ['position', 'normal', 'paint', 'skin']) assert.ok(part[k].every(Number.isFinite), k)
  assert.ok(room.solid.index.length / 3 < 130000)
  assert.ok(room.lamps.length <= 7 && room.panes.length <= 8)
  for (const o of room.blocks) plan.built.add(o)
  const mine = doors.filter((d) => d.house === H)
  assert.equal(mine.length, 2)
  const r = new Run(world, built.collide)
  r.deck = built.level
  const [x, z] = site.world(-17, H.doorZ)
  Object.assign(r, { x, z, y: world.height(x, z) + 0.96, exploring: true })
  const go = (u, v) => {
    const [a, c] = site.world(u, v)
    let i = 0
    for (; i < 1500 && Math.hypot(r.x - a, r.z - c) > 0.35; i++) {
      r.yaw = r.rig = Math.atan2(a - r.x, r.z - c)
      r.step(1 / 60, { forward: 0.6 })
    }
    return i < 1500
  }
  assert.ok(go(-11, H.doorZ), 'cannot get up on the porch')
  assert.equal(go(-7.5, H.doorZ), false, 'the closed door did not stop him')
  mine.forEach((d) => (d.solid.open = true))
  for (const [what, u, v, y] of [
    ['in at the door', -7.6, H.doorZ, 0],
    ['past the sofas', -1.2, 5.75, 0],
    ['to the foot of the stairs', H.A - 0.75, FLIGHT.from + 0.7, 0],
    ['up to the gallery', H.A - 0.75, FLIGHT.to - 0.8, GALLERY],
    ['to the books', -1.6, -3.4, GALLERY],
    ['back down', H.A - 0.75, FLIGHT.to - 0.8, GALLERY],
    ['off the stairs', H.A - 0.75, FLIGHT.from + 0.7, 0],
    ['to the bar', 4.2, -4.4, 0],
    ['to the hire desk', -4.4, -4.6, 0],
    ['round the fire', -4.2, 4.9, 0],
    ['to the big window', 0, H.B - 0.8, 0],
    ['out on the deck', 0, H.hd + 2.2, -0.02],
    ['off the deck', 2.9, H.hd + 11.5, null],
  ]) {
    const there = go(u, v),
      [a, c] = site.local(r.x, r.z)
    assert.ok(there, what + ': stuck at ' + [a, c].map((q) => q.toFixed(1)))
    if (y !== null) assert.ok(Math.abs(r.y - 0.96 - H.top - y) < 0.12, what + ': at height ' + (r.y - 0.96 - H.top).toFixed(2))
  }
})

// --- Skis, pushing off, high jumps, no falls.
const flat = (soft = 0) => new Ride({ ground: () => 1000, powder: () => soft, park: null, blocked: () => false })
const onSkis = (o) => ((o.b.gear = 'ski'), o)
test('a tap is a hop, and Jump held to the end is as high as a room', () => {
  for (const gear of ['board', 'ski']) {
    const high = [0.03, 1.3].map((hold) => {
      const r = flat(),
        o = rider(r, { v: 9 })
      o.b.gear = gear
      let top = 0
      assert.deepEqual(go(r, o, 4, (_, t) => ({ jump: t < hold }), (q) => void (top = Math.max(top, q.y - 1000))), ['air', 'land'])
      return top
    })
    assert.ok(high[0] > 0.15 && high[0] < 0.7, gear + ' hops ' + high[0])
    assert.ok(high[1] > 2.2 && high[1] < 3.4, gear + ' jumps ' + high[1])
  }
})
test('on the flat he gets going by pushing, with a foot or with the poles', () => {
  for (const gear of ['board', 'ski']) {
    const r = flat(),
      o = rider(r)
    o.b.gear = gear
    go(r, o, 1)
    assert.ok(speed(o) < 0.05, 'he rolls away by himself')
    assert.ok(r.push(o.b))
    go(r, o, 1)
    const once = speed(o)
    assert.ok(once > 0.6, gear + ' after one push ' + once)
    for (let i = 0; i < 5; i++) {
      r.push(o.b)
      go(r, o, 1)
    }
    assert.ok(speed(o) > once * 1.3 && speed(o) < 9, gear + ' after six pushes ' + speed(o))
    // Holding the stick forward does it for him.
    const p = rider(r)
    p.b.gear = gear
    go(r, p, 4, { y: 1 })
    assert.ok(speed(p) > 1.2, gear + ' with the stick up ' + speed(p))
  }
})
test('a long flat carries momentum on both sets of gear, then coasting runs out', () => {
  for (const gear of ['board', 'ski']) {
    const coast = (soft, y = 0) => {
      const r = flat(soft), o = rider(r, { v: 15 })
      o.b.gear = gear
      o.b.deep = soft
      go(r, o, 10, { y })
      return { r, o }
    }
    const { r, o } = coast(0)
    assert.ok(-o.z > 108 && speed(o) > 8 && speed(o) < 11, gear + ' after ten seconds ' + speed(o))
    assert.ok(speed(coast(0, 1).o) > speed(o) + 0.6, 'tucking should still help')
    const deep = coast(1).o
    assert.ok(speed(deep) > 5 && speed(deep) < speed(o) - 1, 'powder should still slow the glide')
    go(r, o, 35)
    assert.equal(speed(o), 0)
  }
})
test('the longer glide on level snow still allows a quick stop', () => {
  for (const gear of ['board', 'ski']) {
    const r = flat(), o = rider(r, { v: 15 })
    o.b.gear = gear
    go(r, o, 1.5, { y: -1 })
    assert.equal(speed(o), 0)
    assert.ok(Math.hypot(o.x, o.z) < 12)
  }
})
test('pulled back, the stick swings board or skis across and stops him', () => {
  for (const gear of ['board', 'ski']) {
    const r = roof(0),
      o = rider(r, { v: 14 })
    o.b.gear = gear
    let most = 0
    go(r, o, 1.4, { y: -1 }, (q) => void (most = Math.max(most, Math.abs(q.b.slip))))
    assert.ok(most > 1.1, gear + ' stays pointed downhill: ' + most)
    go(r, o, 6, { y: -1 })
    assert.ok(speed(o) < 0.05, gear + ' slides on at ' + speed(o))
  }
})
test('every way of the stick is a grab of its own, on skis and on a board', () => {
  const r = flat()
  for (const gear of ['board', 'ski']) {
    const names = new Set()
    for (let k = 0; k < 8; k++) {
      const o = rider(r, { v: 9 }),
        a = (k / 8) * 2 * Math.PI
      o.b.gear = gear
      go(r, o, 3, (q, t) => (q.b.air ? { x: Math.sin(a), y: Math.cos(a), grab: q.b.air > 0.05 && q.b.air < 0.9 } : { jump: t < 1.2 }), (q, what) => {
        if (q.b.grab) names.add(q.b.grab)
        return what === 'land'
      })
    }
    assert.equal(names.size, 8, gear + ': ' + [...names].join())
  }
})
test('with falls switched off nothing takes him off his feet', () => {
  const r = roof(0)
  r.safe = true
  // Down out of twenty metres, half way round a somersault.
  const o = onSkis(rider(r, { v: 12 }))
  Object.assign(o.b, { air: 0.5, flip: Math.PI })
  o.y += 20
  o.b.vy = -4
  const said = go(r, o, 4)
  assert.ok(said.every((s) => ['air', 'land'].includes(s)), said.join())
  assert.ok(speed(o) > 1)
})
test('whichever end goes first, he leans into the turn and never out of it', () => {
  for (const gear of ['board', 'ski'])
    for (const back of [false, true]) {
      const r = flat(),
        o = rider(r, { v: 13 })
      o.b.gear = gear
      if (back) (o.yaw = Math.PI), (o.b.switch = true)
      go(r, o, 0.7, { x: 1 })
      // Which way his head goes, over the snow: to the right of the way he rides.
      const way = Math.atan2(o.b.vx, -o.b.vz),
        out = Math.sin(o.b.lean) * Math.cos(o.yaw - way)
      assert.ok(out > 0.3, gear + (back ? ' backwards' : '') + ' leans ' + out)
    }
})
test('a skier who slides off tails first turns round, one who landed a half spin does not', () => {
  const r = roof(0),
    o = onSkis(rider(r, { v: 5 }))
  o.yaw = 3
  go(r, o, 1.6)
  assert.ok(Math.cos(Math.atan2(o.b.vx, -o.b.vz) - o.yaw) > 0.7)
  const p = onSkis(rider(r, { v: 5 }))
  p.yaw = Math.PI
  p.b.switch = true
  go(r, p, 1.6)
  assert.ok(Math.cos(Math.atan2(p.b.vx, -p.b.vz) - p.yaw) < -0.7)
})

// Play from the menu spawn. No repositioning or artificial speed between
// features; a sideways departure from one spoils the approach to the next.
function parkLap(gear, lane = 0, stick = () => ({}), finish = 717) {
  const r = new Run(world, blocked),
    start = starts.find((s) => s.name === 'Terrain park'),
    bars = [], airs = []
  r.ride = ride
  r.gear = gear
  r.reset(start, false, lane)
  for (let i = 0; i < 62 / dt && park.z - r.z < finish; i++) {
    const yaw = r.yaw, rail = r.b.rail, x = r.x
    r.step(dt, stick(r.b, r))
    assert.equal(r.mode, 'board', gear + ': ' + r.reason + ' at ' + r.z)
    if (r.told === 'rail') bars.push(r.b.rail.name)
    if (r.told === 'land') airs.push(r.b.done.air)
    if (rail && r.b.rail) {
      assert.ok(Math.abs(r.yaw - yaw) < 0.13, rail.name + ': snapped through a turn')
      assert.ok(Math.abs(r.x - x) < 0.15, rail.name + ': slid sideways too fast')
    }
  }
  assert.ok(park.z - r.z >= finish, 'stopped short of the run-out')
  return { bars, airs, parts: r.b.parts }
}
test('the park start feeds the whole rail line, including the two curves and the battleship', () => {
  const line = ['Box', 'Double rail', 'C-box', 'S-rail', 'Rainbow rail', 'Battleship']
  for (const gear of ['board', 'ski']) {
    for (const offset of [0, -1.85, 1.85]) {
      const lap = parkLap(gear, offset)
      assert.deepEqual(lap.bars, line)
      assert.equal(lap.parts.filter((p) => p.name === '50-50').length, line.length)
    }
    assert.deepEqual(parkLap(gear, 2.7, undefined, 190).bars, [], 'pulled off a deliberate bypass')
  }
})
test('taps pivot, presses balance over one end and jumping gets off the box early', () => {
  for (const gear of ['board', 'ski']) {
    const first = (sticks) => parkLap(gear, 0, (b) => b.rail ? sticks(b) : {}, 225),
      right = gear === 'ski' ? 'Right slide' : 'Boardslide',
      left = gear === 'ski' ? 'Left slide' : 'Lipslide',
      straight = first(() => ({})),
      base = straight.parts[0]
    for (const [turn, forward, name] of [[1, 0, right], [-1, 0, left], [0, 1, 'Nose press'], [0, -1, 'Tail press'], [1, 1, 'Nose slide'], [-1, -1, 'Tail slide']]) {
      const lap = first(b => ({ turn: b.slid < 3 ? turn : 0, forward }))
      assert.equal(lap.parts[0].name, name)
      assert.ok(lap.parts[0].points > base.points)
    }
    const combo = first((b) => ({ turn: b.slid < 3 || (b.slid > 6 && b.slid < 9) ? 1 : 0 }))
    assert.equal(combo.parts[0].name, right + ' to Switch-up')
    const pop = first((b) => ({ load: b.slid < 8 }))
    assert.ok(pop.airs[0] > straight.airs[0] + 0.4, 'no ollie')
    assert.ok(pop.parts[0].points < base.points, 'counted the full rail after popping out early')
  }
})
test('a rail follows partial and full gamepad arcs from either side, even across the angle seam', () => {
  for (const gear of ['board', 'ski']) for (const dir of [-1, 1]) {
    for (const quarters of [1, 2, 4, 8]) {
      const pad = new Pad()
      let frame = 0, angle
      const lap = parkLap(gear, 0, b => {
        assert.equal(b.revert, null)
        if (!b.rail) return {}
        // Include a slow 90° sweep at 15 Hz and a rapid double turn at 30 Hz.
        const samples = quarters === 1 ? 20 : 9 * quarters
        const n = Math.floor(frame++ / (quarters === 1 ? 8 : 4))
        if (n > samples) {
          if (b.s > 41 && b.s < 43) angle = b.turn
          return {}
        }
        const a = dir * (quarters * n / samples - 1) * Math.PI / 2
        // An uneven thumb path from the side opposite the turn.
        const radius = 0.83 + 0.13 * Math.cos(n * 0.7)
        pad.read({ axes: [radius * Math.sin(a), -radius * Math.cos(a)], buttons: [] })
        assert.ok(dir * b.turn >= -0.01)
        assert.ok(Math.abs(b.press) < 0.1)
        return { turn: pad.x, forward: pad.y, analog: true }
      }, 225)
      assert.ok(Math.abs(angle - dir * quarters * Math.PI / 2) < 0.04, [gear, dir, quarters, angle].join(' '))
      if (quarters >= 4) assert.equal(lap.parts[0].name, 'Rail spin ' + quarters * 90 + '°')
    }
  }
})

test('a thumb can circle between ticks, reverse partway and lift without triggering a second tap', () => {
  for (const dir of [-1, 1]) {
    let next = 0
    const lap = parkLap('board', 0, b => {
      if (!b.rail) {
        assert.equal(b.railArc, null)
        return {}
      }
      if (!next || (next === 1 && b.s > 24)) {
        if (next) assert.ok(Math.abs(b.turn - dir * 2 * Math.PI) < 0.05)
        for (let i = 0; i <= (next ? 2 : 4); i++) {
          const a = (next ? -dir : dir) * i * Math.PI / 2
          const x = Math.sin(a), y = Math.cos(a)
          bufferTurn(b, x, y)
          railSweep(b, x, y)
        }
        railSweep(b, 0, 0)
        assert.equal(readTurn(b, 0, 0), 0)
        next++
      }
      if (b.s > 39) assert.ok(Math.abs(b.turn - dir * Math.PI) < 0.05)
      return {}
    }, 225)
    assert.equal(lap.parts[0].name, 'Rail spin 360°')
    assert.equal(next, 2)
  }
})

test('adding a press to a held keyboard slide keeps the stance, and a paused sweep can press too', () => {
  for (const direction of [-1, 1]) for (const forward of [-1, 1]) {
    let press
    parkLap('board', 0, b => {
      if (!b.rail) return {}
      if (b.s > 9 && b.s < 13) {
        assert.ok(Math.abs(b.turn - direction * Math.PI / 2) < 0.04)
        press = b.grind
      }
      return { turn: direction, forward: b.s > 4 ? forward : 0 }
    }, 225)
    assert.equal(press, forward > 0 ? 'Nose slide' : 'Tail slide')
  }
  let half, held
  parkLap('board', 0, b => {
    if (!b.rail) return {}
    if (!b.railArc) {
      railSweep(b, 0, 1)
      railSweep(b, 1, 0)
    }
    if (b.s > 9.5 && b.s < 10) half = b.grind
    if (b.s > 16 && b.s < 19) held = b.grind
    return { forward: -1 }
  }, 225)
  assert.equal(half, 'Rail spin 180°')
  assert.equal(held, 'Tail press')
})

test('the five jumps chain from a coast to a full tuck, with room for a loaded pop', () => {
  for (const gear of ['board', 'ski']) {
    for (const [forward, preload] of [[0, 0], [0.5, 13], [1, 25]]) {
      const lap = parkLap(gear, park.JUMPS, (b, r) => ({
        forward: b.air ? 0 : forward,
        load: tables.some((j) => r.z - j.z < preload && r.z - j.z > 0.8),
      }), 718)
      assert.equal(lap.airs.length, 5)
      assert.ok(lap.airs.every((t) => t > 1), lap.airs.join())
      assert.ok(Math.min(...lap.airs.slice(2, 4)) > (preload ? 2.4 : 1.9), lap.airs.join())
    }
  }
})

test('holding a separate grab while tucked through every tabletop never starts an accidental flip', () => {
  for (const gear of ['board', 'ski']) for (const forward of [0.5, 1]) {
    const lap = parkLap(gear, park.JUMPS, (b) => {
      assert.ok(Math.abs(b.flip) < 0.001)
      return { forward, stunt: true, reach: [0, 0] }
    }, 738)
    assert.equal(lap.airs.length, 5)
    assert.ok(lap.parts.some(p => p.name.includes(gear === 'ski' ? 'Safety' : 'Indy')))
  }
})

test('spin on, rotate along the box, pop into a grab and ride away on both sets of gear', () => {
  for (const gear of ['board', 'ski']) for (const turn of [-1, 1]) {
    const lap = parkLap(gear, 0, (b, r) => {
      const q = park.z - r.z
      if (q >= 148 && q < 153) return { load: true }
      if (b.air && q < 177) return { turn: b.air < 0.24 ? turn : 0 }
      if (b.rail) {
        const left = b.rail.long - b.s
        return { turn, load: left <= 12 && left > 5 }
      }
      if (b.air) return { turn: b.air < 0.28 ? turn : 0, stunt: true, reach: [0, 0] }
      return {}
    }, 242)
    assert.deepEqual(lap.parts.map(p => p.name), ['180° on', 'Rail spin 360°', '270° out ' + (gear === 'board' ? 'Indy' : 'Safety')])
    assert.ok(lap.parts.every(p => p.points > 0))
    const tour = parkLap(gear, 0, b => b.rail ? { turn } : {})
    assert.equal(tour.bars.length, 6)
    assert.ok(tour.parts.filter(p => p.name.includes('Rail spin')).length === 6)
  }
})

test('a held nose slide can spin either way through the end of every feature and ride out', () => {
  for (const gear of ['board', 'ski']) for (const turn of [-1, 1]) {
    const lap = parkLap(gear, 0, b => {
      b.grindInput = b.rail ? [1, 1] : null
      if (b.rail && b.rail.long - b.s < 1) assert.ok(Math.abs(b.pivot * turn - 4) < .01, 'automatic exit changed the pivot')
      return { turn: b.rail && b.slid > 6 ? turn : 0, analog: true }
    })
    assert.equal(lap.bars.length, 6)
    assert.equal(lap.parts.filter(p => p.name.startsWith('Nose slide to Rail spin')).length, 6)
  }
})

test('longer steel stays above the local snow with room for an approach and a landing', () => {
  for (const rail of park.rails.filter(r => r.course)) {
    assert.ok(rail.long >= 35)
    for (let s = 1; s < rail.long; s += 0.25) {
      const p = park.on(rail, s)
      assert.ok(p.y - park.top(p.x, p.z) > 0.25, rail.name)
    }
  }
})

test('winding up on a straight rail approach holds the chosen line until takeoff', () => {
  for (const gear of ['ski', 'board']) for (const turn of [-1, 1]) for (const start of [143, 148, 152]) {
    const lap = parkLap(gear, 0, (b, r) => {
      const q = park.z - r.z
      return { load: q > 142 && q <= 153, turn: q > start && q <= 158 ? turn : 0 }
    }, 195)
    assert.deepEqual(lap.bars, ['Box'])
    assert.match(lap.parts[0].name, /° on/)
  }
})

test('a settled slide with a neutral pause is credited before a full rail rotation', () => {
  for (const gear of ['board', 'ski']) {
    const lap = parkLap(gear, 0, b => b.rail && (b.s < 2 || b.s >= 12) ? { turn: 1 } : {}, 225)
    assert.match(lap.parts[0].name, /^(Boardslide|Right slide) to Rail spin/)
  }
})

test('the 18 park features give a real grind, gradual exits and time to line up', () => {
  assert.equal(park.rails.filter(r => r.course && !r.pro).length, 18)
  for (const gear of ['ski', 'board']) for (const lane of [-6, 0, 6]) for (const forward of [0, 1]) {
    let start, end, exited, count = 0
    const lap = parkLap(gear, lane, (b, r) => {
      if (r.told === 'rail') {
        start = b.time
        if (end) assert.ok(start - end > 2.8, 'too close together ' + (start - end))
      } else if (r.told === 'off') {
        end = b.time
        count++
        exited = r.speed
        assert.ok(end - start > 2.4, 'short grind ' + (end - start))
        assert.ok(exited < 15.5, 'fast exit ' + exited)
      } else if (end && b.time - end < 1) {
        assert.ok(r.speed < 16.5 && r.speed - exited < 3.25, 'speed surge after grind ' + r.speed)
      }
      return { forward }
    })
    assert.equal(lap.bars.length, 6)
    assert.equal(count, 6)
  }
})

test('there is time to touch down, steer out of the middle and line up an adjacent rail', () => {
  for (const gear of ['board', 'ski']) for (const side of [-1, 1]) for (const forward of [0, 1]) {
    const lap = parkLap(gear, 0, (b, r) => {
      const q = park.z - r.z
      // Aim just over a second ahead. Let go nine metres before the second bar.
      const error = park.x + side * 6 - r.x - b.vx * 1.15
      const turn = q > 206 && q < 244 && !b.air && !b.rail ? Math.max(-1, Math.min(1, error * 0.225)) : 0
      return { forward, turn }
    }, 262)
    assert.deepEqual(lap.bars, ['Box', side > 0 ? 'Kink rail' : 'Rainbow rail'])
  }
})

test('a slightly early pop on the transition leaves the snow exactly once on each jump', () => {
  for (const gear of ['board', 'ski']) for (const release of [2, 5, 8]) {
    const lap = parkLap(gear, park.JUMPS, (b, r) => ({
      forward: b.air ? 0 : 0.6,
      load: tables.some(j => r.z - j.z < 18 && r.z - j.z > release),
    }), 727)
    assert.equal(lap.airs.length, 5)
    assert.ok(lap.airs.every(t => t > 1.6), lap.airs.join())
  }
})

test('Big Air from the start button clears the deck and lands one air on the prepared downslope', () => {
  const lane = lines.find(l => l.key === 'bigair'), j = park.bigAir
  for (const gear of ['board', 'ski']) for (const forward of [0, 1]) for (const release of [null, 7, 2, 0]) {
    const r = new Run(world, blocked)
    r.ride = new Ride({ ground: park.top, powder: loose, park, blocked })
    if (gear === 'ski') r.ride.glide = r.ride.grip = 0.8
    r.gear = gear
    r.reset(starts.find(s => s.name === 'Terrain park'), false, lane.right, lane.ahead)
    let height, apex = 0, air = 0, startsSeen = 0
    for (let i = 0; i < 22 / dt && r.z > j.z - 115; i++) {
      const left = r.z - j.z
      r.step(dt, { forward: r.b.air ? 0 : forward, load: release !== null && left > release && left < 22 })
      assert.equal(r.mode, 'board', r.reason)
      if (r.told === 'air') {
        startsSeen++
        assert.ok(Math.abs(left) < 1.8, 'early takeoff ' + left)
        height = r.y
      }
      if (r.b.air) apex = Math.max(apex, r.y - height)
      if (r.told === 'land') {
        air = r.b.done.air
        assert.ok(park.landing(r.x, r.z) > 0.95, 'missed landing apron')
      }
    }
    assert.equal(startsSeen, 1)
    assert.ok(air > (release === null ? 3.3 : 3.8), 'airtime ' + air)
    assert.ok(apex > (release === null ? 6 : 9), 'rise ' + apex)
  }
})

test('the extended park is cleared and floodlit from its three jib stages through the last cliff', () => {
  const original = places.park.points
  assert.ok(park.L >= 2 * (original[0][1] - original.at(-1)[1]))
  assert.equal(park.rails.filter(r => r.pro).length, 9)
  assert.equal(park.pieces.filter(p => p.jump && p.x === park.x).length, 4)
  assert.equal(park.pieces.filter(p => p.jump && p.x === park.x + park.JUMPS).length, 10)
  const lights = []
  park.floodlights((x, z, radius, warm, power) => lights.push({ x, z, radius, power }))
  for (const p of park.pieces.filter(p => p.jump || p.pipe))
    assert.ok(lights.some(l => Math.hypot(l.x - p.x, l.z - p.z) < l.radius && l.power > 0.5))
})

test('park lines feed the cliff and snow field target without teleports or forced speed', () => {
  const start = starts.find(s => s.name === 'Terrain park')
  for (const [key, rails, jumps] of [['rails', 9, 5], ['jumps', 0, 12], ['pro', 3, 5], ['cliff', 0, 1]]) {
    const lane = lines.find(l => l.key === key)
    for (const gear of ['board', 'ski']) for (const tuck of [0, 1]) {
      const r = new Run(world, blocked)
      r.ride = new Ride({ ground: park.top, park, powder: loose, blocked })
      if (gear === 'ski') r.ride.glide = r.ride.grip = .8
      r.gear = gear
      r.reset(start, false, lane.right, lane.ahead)
      let bars = 0, airs = 0, cliffHeight = 0, lastAir = 0
      for (let i = 0; i < 221 / dt && r.z > -4340; i++) {
        const load = tuck && park.pieces.some(j => j.jump && Math.abs(r.x - j.x) < 8 && r.z - j.z > 2 && r.z - j.z < 22)
        r.step(dt, { forward: r.b.air ? 0 : tuck, load })
        if (r.mode !== 'board') assert.fail([gear, key, r.z, r.reason].join(' '))
        if (r.told === 'rail') bars++
        if (r.z < park.cliff.z) cliffHeight = Math.max(cliffHeight, r.y - park.top(r.x, r.z))
        if (r.told === 'land' && r.b.done.air > 1) {
          airs++
          lastAir = r.b.done.air
          if (r.z < park.cliff.z) assert.ok(park.landing(r.x, r.z) > .9)
        }
      }
      assert.equal(bars, rails, gear + ' ' + key)
      assert.equal(airs, jumps, gear + ' ' + key)
      assert.ok(lastAir > 2.8 && cliffHeight > 27)
      assert.ok(Math.hypot(r.x + 3420, r.z + 4340) < 1, 'missed the snow field target')
    }
  }
})
