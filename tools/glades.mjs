// npm run play -- --script tools/glades.mjs --size phone --site 54
import assert from 'node:assert/strict'
import { glades } from '../src/glades.js'
import { starts } from '../src/world.js'

// This function runs inside the page, once per frame. Aim through alternating
// gaps in the wood rather than holding the stick straight down the map line.
function weave(s) {
  const g = window.wood
  if (s.phase !== 'board' || s.impact != null || s.z <= g.until) return true
  const d = g.points[0][1] - s.z
  const heading = Math.atan2(s.x - g.x, g.z - s.z)
  const speed = 60 * Math.hypot(s.x - g.x, s.z - g.z)
  g.x = s.x
  g.z = s.z
  const ahead = 5 + speed * 0.75, k = (d + ahead) / 5
  const i = Math.max(0, Math.min(g.points.length - 2, Math.floor(k)))
  const centre = g.points[i][0] + (g.points[i + 1][0] - g.points[i][0]) * (k - i)
  const x = centre + 5 * Math.sin((d + ahead) * Math.PI / 50)
  const steer = Math.atan2(x - s.x, ahead) - heading
  const turn = Math.max(-1, Math.min(1, 2.2 * steer))
  const push = speed < 9 ? 0.5 : speed > 14 ? -0.45 : 0
  if (s.board.air) fallLineTest.stick(0, 0)
  else fallLineTest.stick(turn, push)
}

export default async function gladeRun(g) {
  await g.launchpad()
  for (const [i, wood] of glades.entries()) {
    await g.page.evaluate(([site, gear, points]) => {
      fallLineTest.gear(gear)
      fallLineTest.go(site)
      const { x, z } = fallLineTest.state()
      window.wood = { x, z, points }
    }, [starts.indexOf(wood.start), i ? 'board' : 'ski', wood.points])
    const frames = [
      ['entry', wood.start.z - 2],
      ['turn', wood.start.z - (i ? 219 : 145)],
      ['lower', wood.start.z - (i ? 456 : 365)],
      ['exit', wood.points.at(-1)[1] + 6],
    ]
    for (const [label, z] of frames) {
      await g.page.evaluate((goal) => { window.wood.until = goal }, z)
      const s = await g.run(60, weave)
      assert.equal(s.phase, 'board', wood.name + ' ' + s.reason)
      assert.ok(s.impact == null && s.z <= z, wood.name + ' stopped at ' + s.z)
      if (label !== 'exit') await g.shot(wood.name + ' ' + label)
    }
    await g.page.evaluate(() => {
      fallLineTest.stick(0, 0)
      delete window.wood
    })
  }
}
