// npm run play -- --site 31 --size phone --script tools/contest.mjs
import assert from 'node:assert/strict'

export default async function contest(g) {
  await g.click('[data-lane="pro"]')
  await g.launchpad()
  const ride = async (when, name) => {
    const s = await g.run(40, when)
    assert.equal(s.phase, 'board', s.reason)
    console.log(name, Math.round(s.x), Math.round(s.z), Math.round(s.kmh), s.board?.rail)
    if (name) await g.shot(name)
    return s
  }
  await ride(s => s.z < -2087, 'gate')
  await ride(s => s.z < -2165, 'rail')
  await ride(s => s.z < -2435, 'approach')
  await ride(s => s.z < -2457, 'air')
  await g.run(1/60)
  await g.shot('air next frame')
  await ride(s => s.z < -2750, 'park')
  await ride(s => s.z < -3020, 'link')
  await ride(s => s.z < -3450)
  await ride(s => s.z < -3900, 'bend')
  await ride(s => s.z < -4130, 'cliff')
  await ride(s => s.z < -4185, 'above the field')
  const s = await ride(s => s.z < -4340, 'target')
  assert.ok(Math.abs(s.x + 3420) < 3)
}
