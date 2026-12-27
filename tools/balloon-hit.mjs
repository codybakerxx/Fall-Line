// npm run play -- --script tools/balloon-hit.mjs --site 43 --size phone
import assert from 'node:assert/strict'
import { launch } from '../src/flight.js'

export default async function collisions(g) {
  const { page } = g
  await g.launchpad()
  for (const fabric of [true, false]) {
    const label = fabric ? 'envelope' : 'basket'
    await page.evaluate(() => fallLineTest.go(43))
    // First leave the actual basket through its door.
    await g.takeoff()
    const out = await g.run(1.6)
    assert.equal(out.phase, 'air', out.reason)
    const yaw = Math.PI
    await page.evaluate(p => fallLineTest.move(p), {
      x: 120.15, y: fabric ? 3456 : 3440.64, z: fabric ? 4455 : 4463,
      yaw, rig: yaw, speed: 52, hop: false,
      f: { ...launch(52), yaw, flight: 1, spread: 1, vy: 0, time: out.airtime },
    })
    await g.run(1 / 30)
    await g.shot(label + ' approach')
    let s = await g.run(0.5, s => s.impact !== null)
    assert.equal(s.phase, 'crashed')
    assert.equal(s.reason, fabric ? 'Hit the balloon' : 'Hit the basket')
    assert.ok(s.body && s.body.height > 500)
    const initial = s.body
    s = await g.run(1, s => s.impact >= 0.12)
    await g.shot(label + ' contact')
    if (fabric) assert.ok(s.body.z > initial.z + 0.3, 'no compression')
    s = await g.run(2, s => s.impact >= 0.59)
    if (fabric) assert.ok(s.body.z < initial.z - 4, 'no outward bounce')
    await g.shot(label + ' rebound')
    s = await g.run(6)
    assert.ok(s.body.y < initial.y - 50 && !s.body.settled && s.body.height > 100)
    await g.shot(label + ' falling')
    s = await g.run(50, s => s.body.settled)
    console.log(label, s.impact, s.body)
    assert.ok(s.body.settled && Math.abs(s.body.height) < 2.5)
    // These approaches land in the woods and in the pool below the falls.
    assert.equal(s.body.water, !fabric)
    assert.ok(s.recorded > s.impact && s.impact > 10)
    await g.shot(label + ' ground')
    assert.equal((await g.run(4)).screen, 'result')
    await g.press('KeyV')
    assert.equal((await g.state()).screen, 'replay')
    await g.press('Space')
    for (let i = 0; i < 45; i++) await g.press('ArrowRight')
    await g.shot(label + ' replay')
    await g.press('End')
    await g.shot(label + ' replay landing')
    const { eye, body } = await g.state()
    assert.ok(Math.hypot(eye[0] - body.x, eye[1] - body.y, eye[2] - body.z) > 1.5, 'replay inside pilot')
    await g.press('Escape')
  }
}
