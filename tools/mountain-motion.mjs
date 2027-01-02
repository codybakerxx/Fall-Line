// Inspect the moving fleet from a reproducible set of near cameras, then
// approach rider 10 on the actual downhill line at walking and flight speeds.
// npm run play -- --site 3 --size desktop --detail high --script tools/mountain-motion.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Lift } from '../src/gondola.js'

export default async function motion(g) {
  await g.launchpad()
  const { page } = g
  const tall = process.env.FULL_HD === '1'
  const hide = await page.addStyleTag({ content: '#stage> :not(#view){display:none!important}' })
  const lift = new Lift(JSON.parse(readFileSync(new URL('../public/world/places.json', import.meta.url))).lift)
  const bike = t => page.evaluate(t => fallLineTest.bikers(t)[10], t)
  const selected = process.env.VIEWS?.split(',')
  const want = name => !selected || selected.includes(name)
  await page.setViewportSize(tall ? { width: 1920, height: 1080 } : { width: 960, height: 540 })
  await page.evaluate(() => new Promise(requestAnimationFrame))
  async function frame(eye, look, fov, t, label, adjacent = false) {
    if (!adjacent) {
      // Prime the stream at a smaller scale on slower test machines.
      await page.evaluate(() => fallLineTest.setQuality(0.5))
      await g.view(eye, look, fov, t)
      await page.evaluate(() => fallLineTest.settle())
      await page.evaluate(() => fallLineTest.setQuality(1))
    }
    await g.view(eye, look, fov, t)
    await g.still(label)
  }
  for (const [name, angle, d, h] of [
    ['gondola', 0.84, 7.62, 1.77],
    ['passengers', 2.72, 0.65, 1.24],
  ]) {
    if (!want(name)) continue
    const c = lift.cabin(32, 0, {})
    const car = (x, y, z) => [c.x + x * Math.cos(c.yaw) + z * Math.sin(c.yaw), c.floor + y, c.z - x * Math.sin(c.yaw) + z * Math.cos(c.yaw)]
    await frame(car(Math.sin(angle) * d, h, Math.cos(angle) * d), car(0, d < 2 ? 1.02 : 1.79, 0), d < 2 ? 80 : 39, 0, name)
  }
  for (const [name, t, delta, d, h] of [
    ['jump', 4.96, 1.18, 4.45, 1.32],
    ['landing', 5.68, -1.3, 4.1, 1.45],
    ['carve', 0.01, 0.93, 4.83, 1.21],
    ['patrol', 0.8, Math.PI - 0.6, 3.4, 2.7],
  ]) {
    if (!want(name)) continue
    const snow = name === 'carve' || name === 'patrol'
    for (const offset of tall ? [0] : [0, 1 / 60]) {
      const time = t + offset
      const r = snow
        ? await page.evaluate(([t, id]) => fallLineTest.traffic(t).find(p => p.id === id), [time, name === 'patrol' ? 7 : 0])
        : await bike(time)
      const a = r.yaw + delta
      await frame(
        [r.x + d * Math.sin(a), r.y + h, r.z + (snow ? -1 : 1) * d * Math.cos(a)],
        [r.x, r.y + (snow ? 0.71 : 0.89), r.z],
        38,
        time,
        name + (offset ? ' next' : ''),
        !!offset,
      )
    }
  }
  if (want('crossing')) {
    const clock = (await g.run(9)).clock
    const target = await bike(clock + 2.3)
    await page.evaluate(({ x, y, z, yaw }) => fallLineTest.move({ x, z, y: y + 0.96, yaw: -yaw, rig: -yaw, speed: 0 }), target)
    const stop = await g.run(3)
    const r = await bike(stop.clock)
    console.log('Walk across', stop.phase, r.speed, Math.hypot(r.x - stop.x, r.z - stop.z))
    assert.equal(stop.phase, 'walk')
    assert.equal(r.speed, 0)
    assert.ok(Math.hypot(r.x - stop.x, r.z - stop.z) > 1)
    await g.shot('yield')
    await page.evaluate(() => fallLineTest.go(3))
    const now = (await g.state()).clock
    const p = await bike(now + 0.055)
    const yaw = -p.yaw
    await page.evaluate(s => fallLineTest.approach(s), {
      x: p.x - 3.55 * Math.sin(yaw),
      y: p.y + 1.1,
      z: p.z + 3.55 * Math.cos(yaw),
      yaw,
      speed: 65,
    })
    const hit = await g.run(0.3, s => s.phase === 'crashed')
    assert.equal(hit.reason, 'Hit a mountain biker')
    await g.shot('crossing')
  }
  await hide.evaluate(e => e.remove())
}
