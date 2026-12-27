// npm run play -- --script tools/visitors.mjs --site 30 --size landscape
import assert from 'node:assert/strict'

export default async function visitors(g) {
  const { page } = g
  const list = t => page.evaluate(t => fallLineTest.traffic(t), t)
  await g.launchpad()
  await page.evaluate(() => {
    for (const n of document.querySelectorAll('#hud, .tools, #after, #touch, #chart')) n.style.visibility = 'hidden'
  })
  async function photograph(t, which, distance, angle, height, label) {
    const r = (await list(t)).find(which)
    const eye = [r.x + distance * Math.sin(r.yaw + angle), r.y + height, r.z - distance * Math.cos(r.yaw + angle)]
    const look = [r.x, r.y + (r.role ? 0.65 : 0.8), r.z]
    await g.view(eye, look, 38, t)
    await g.still(label)
  }
  await photograph(0, p => p.id === 0, 4.3, 0.81, 1.24, 'carve')
  await photograph(1 / 30, p => p.id === 0, 4.3, 0.81, 1.24, 'next frame')
  await photograph(0.8, p => p.id === 14, 4.1, -0.82, 1.4, 'board')
  await photograph(0.8, p => p.id === 7, 3.4, Math.PI - 0.6, 2.7, 'ski patrol')
  await photograph(5, p => p.role === 'patient', 5.45, -1.37, 1.55, 'first aid')
  const t = 9
  const a = (await list(t)).find(p => p.id === 0)
  assert.equal(a.brake, 1)
  await photograph(t, p => p.id === 0, 3.5, 0, 2.2, 'stopped')
  const state = await g.run(t)
  const stopped = (await list(state.clock)).find(p => p.id === 0)
  assert.equal(stopped.speed, 0)
  const yaw = stopped.yaw - 1.29
  await page.evaluate(q => fallLineTest.board(q), { x: stopped.x - 2 * Math.sin(yaw), z: stopped.z + 2 * Math.cos(yaw), yaw, speed: 19 })
  const hit = await g.run(0.4, s => s.phase === 'crashed')
  assert.equal(hit.reason, 'Hit a skier')
  const after = await g.run(1.36)
  const other = (await list(after.clock)).find(p => p.id === 0)
  assert.ok(Math.hypot(other.x - stopped.x, other.z - stopped.z) > 2)
  await photograph(after.clock, p => p.id === 0, 5, 0.7, 2.9, 'collision')
}
