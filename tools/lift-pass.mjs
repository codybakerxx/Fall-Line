// npm run play -- --script tools/lift-pass.mjs --site 3 --size desktop --detail low
// Only the run-in is scripted. Contact, deployment, playback and recovery
// go through the game. Exercise both ropes and a car travelling over open air.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { Lift, GAUGE } from '../src/gondola.js'

export default async function pass(g) {
  const lift = new Lift(JSON.parse(readFileSync(new URL('../public/world/places.json', import.meta.url))).lift)
  const p = lift.pieces[5], m = p.from + Math.hypot(p.d, p.b.y - p.a.y) / 2
  await g.launchpad()
  const go = async () => {
    await g.page.evaluate(() => fallLineTest.go(3))
    return (await g.state()).clock
  }
  const snap = async label => {
    await g.page.evaluate(() => {
      fallLineTest.step(true)
      fallLineTest.refreshHud()
    })
    await g.still(label)
  }
  const approach = async (at, yaw, speed, vy, dist, dy) => {
    await g.page.evaluate(start => fallLineTest.approach(start),
      { x: at.x - dist * Math.sin(yaw), y: at.y + dy, z: at.z + dist * Math.cos(yaw), yaw, speed, vy })
  }
  for (const mode of ['dive', 'crossing', 'deploy', 'cabin']) {
    const t = await go()
    const side = mode === 'crossing' ? -1 : 1
    const at = lift.at(m, side * GAUGE, {}), yaw = Math.atan2(p.dz * side, p.dx * side)
    if (mode === 'cabin') {
      const car = lift.cars.map(c => lift.cabin(c.i, t + .14, {}))
        .find(c => c.stop < 0 && c.speed > 7.8 && c.floor > 1250 && c.floor < 1690 && !c.joint)
      assert.ok(car)
      await approach(car, Math.PI / 2 - car.yaw, 68, 0, 10.6, -2.81)
    } else if (mode === 'dive') await approach(at, yaw, 4.75, -153.6, .21, 7)
    else if (mode === 'crossing') await approach(at, yaw, 155, 0, 8, 0)
    else {
      await approach(at, yaw, 23, -1, 16, -1)
      await g.dive()
    }
    await g.run(mode === 'deploy' ? .78 : 1 / 60)
    if (mode === 'deploy' || mode === 'cabin') await g.shot(mode + ' approach')
    const hit = await g.run(1.3, s => s.impact !== null || s.phase === 'crashed')
    console.log(mode, hit.phase, hit.reason, hit.kmh, hit.canopy, hit.body?.height)
    assert.equal(hit.phase, 'crashed')
    assert.equal(hit.reason, mode === 'cabin' ? 'Hit a gondola cabin' : 'Caught the gondola cable')
    assert.ok(hit.body && hit.body.height > 3)
    if (mode === 'deploy') assert.ok(hit.canopy > .2 && hit.canopy < .8)
    await snap(mode + ' impact')
    const tumble = await g.run(.7)
    assert.ok(tumble.impact > 0 && Number.isFinite(tumble.body.speed))
    if (mode === 'cabin' || mode === 'deploy') await snap(mode + ' tumble')
  }
}
