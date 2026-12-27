// Takes the small pictures the menus show, in the game itself, and writes them
// to public/places. Run it after the land has changed:
//   npm run play -- --script tools/pictures.mjs --size desktop --detail high
// To redo a few of them, name them: ONLY=storegg,balloon npm run play -- ...
import { mkdir, writeFile } from 'node:fs/promises'
import { fields, starts } from '../src/world.js'
import { kindOf, levels, slug } from '../src/levels.js'
import { BLUE, ICEFALL, KNIFE, LINE, MONARCH, NARROWS, TUNNEL } from './ace.js'

const W = 720,
  H = 450,
  folder = new URL('../public/places/', import.meta.url),
  only = process.env.ONLY?.split(',')
const GORGE = [0, 1, [230, -1500, 34], [157, -1764, 24], [95, -2100, 30], [70, -2400, 34], 8, 9, [372, -3697, 34], [470, -3860, 34], [534, -4024, 34]]
// Camera and what it looks at, both from him: ahead, to his right, up.
const behind = [[-6.5, 2.8, 2.6], [12, -0.6, -3.4], 58],
  walker = [[-4.6, 1.9, 1.3], [16, -1.2, 0.4], 58],
  rider = [[6.2, -3.4, 1.5], [-1.5, 0.4, 0.1], 50]
// Seen from in front of him: the wall he has just jumped from.
const wall = [[10, 5.5, 0.6], [-14, -3, -0.4], 62],
  over = [[-6, 3, 4.4], [12, -1.5, -8], 60]
const special = {
  'west-wall': wall,
  'east-wall': [[9, -5.5, 1.2], [-14, 3, 0.2], 62],
  'the-shield': wall,
  'cold-wall': [[10, -6, 1.5], [-14, 3, 0.6], 62],
  'red-wall': wall,
  'high-shoulder': over,
  'red-rim': over,
  'frost-gorge': [[-6, 3, 5.6], [12, -1.5, -11], 62],
  'fir-ridge': [[-7, -3.4, 4], [12, 6, -7], 60],
  'north-icefall': [[-6, -2.6, 3.6], [12, 1, -5.4], 62],
  'middle-wall': wall,
  'monarch-line': over,
  'fjord-village': [[-9, 3, 3.4], [30, -1.5, -1], 56],
  'red-beach': [[-7, 2.6, 2.6], [30, -4, -1], 56],
  'snow-field': [[-9, 3, 3.6], [30, 0, -2], 56],
  'ski-lodge': [[-7.5, 2.2, 1.6], [24, 1.5, 1.2], 58],
  'lift-station': [[-6, -2, 2.1], [20, 3, 1.4], 62],
  glacier: [[-6.4, 2.2, 2.3], [16, -1, -0.8], 60],
  'fir-glades': [[-6.5, 2.3, 3.9], [16, -2.3, -4.5], 60],
  'raven-glades': [[-6.6, -2.2, 4.4], [15, 2.6, -5.6], 61],
  'terrain-park': [[-7, 2.6, 2.6], [16, -1.2, -2.6], 58],
  'blue-hall': [[-4.6, 1.7, 2.2], [14, -0.8, 0.9], 66],
  'monarch-peak': [[-8, 3.4, 3.4], [16, 0.5, -5.4], 62],
  balloon: [[-15, 11, 6], [0, -1, 7.5], 68],
  'swing-bridge': [[-4.6, 1.5, 1.5], [20, -1, -1.4], 64],
  'flower-basin': [[-4.2, 1.7, 1.0], [16, -1, 1.4], 62],
  'mirror-lake': [[-7, 2.4, 2.0], [30, -4, 1.6], 60],
  'old-mill': [[-5, 2.2, 1.7], [16, -1.4, 2.6], 64],
  'silver-basin': [[-7, 2.4, 1.8], [24, -2, 1.6], 60],
}

export default async (g) => {
  await mkdir(folder, { recursive: true })
  const { page } = g
  const want = (name) => !only || only.includes(name)
  async function snap(name, [eye, look, fov], state) {
    // The snow gear is fetched when it is first wanted.
    await page.evaluate(() => fallLineTest.step())
    await page.waitForFunction(() => fallLineTest.dressed(), null, { timeout: 60000 })
    const s = state ?? (await g.state()),
      f = [Math.sin(s.yaw), -Math.cos(s.yaw)],
      at = ([a, b, u]) => [s.x + f[0] * a - f[1] * b, s.y + u, s.z + f[1] * a + f[0] * b]
    const url = await page.evaluate(
      ([eye, look, fov, inside, W, H]) => {
        const T = fallLineTest
        // He is put where he belongs first, then the picture is taken.
        T.step()
        if (!inside) eye[1] = Math.max(eye[1], T.height(eye[0], eye[2]) + 1)
        for (let i = 0; i < 3; i++) T.view(eye, look, fov)
        const c = document.createElement('canvas')
        c.width = W
        c.height = H
        const pen = c.getContext('2d')
        pen.imageSmoothingQuality = 'high'
        pen.drawImage(document.querySelector('#view'), 0, 0, W, H)
        return c.toDataURL('image/webp', 0.78)
      },
      [at(eye), at(look), fov, s.site === 'Blue hall' || s.site === 'under the ice', W, H],
    )
    const data = Buffer.from(url.split(',')[1], 'base64')
    await writeFile(new URL(name + '.webp', folder), data)
    console.log('  ' + name.padEnd(24) + (data.length / 1024).toFixed(1).padStart(6) + ' KB')
  }
  const go = (start) => page.evaluate((s) => fallLineTest.go(s), start)
  // Off the edge of wherever he stands.
  async function jump() {
    await g.hold('KeyW')
    const s = await g.run(9, (s) => s.ready)
    await g.dive()
    await g.release('KeyW')
    return s
  }
  await g.launchpad()
  await page.setViewportSize({ width: 1080, height: 675 })
  for (const [i, s] of starts.entries()) {
    const name = slug(s.name),
      kind = kindOf(s)
    if (!want(name)) continue
    await go(i)
    if (kind === 'cliff') {
      await jump()
      await g.run(2.4)
    } else if (kind === 'sky') await g.run(2)
    else if (kind === 'board') {
      await g.run(s.name === 'The Bowl' ? 3.4 : 2.2)
      // In the park his own spray would hide him.
      if (s.name !== 'Terrain park') await page.evaluate(() => fallLineTest.stick(-0.9, 0))
      await g.run(0.9)
      await page.evaluate(() => fallLineTest.stick(0, 0))
    } else if (s.inside) await g.run(0.2)
    else {
      await g.hold('KeyW')
      await g.run(0.7)
      await g.release('KeyW')
    }
    // Keep the view down the open corridor while he turns towards its trees.
    const pose = name.endsWith('-glades') ? { ...await g.state(), yaw: s.yaw } : undefined
    await snap(name, special[name] ?? { cliff: behind, sky: behind, board: rider, foot: walker }[kind], pose)
  }
  // Under the canopy, over each target.
  for (const l of levels('target').filter((l) => l.start.air)) {
    if (!want(l.picture)) continue
    await go(l.start)
    await g.run(1.5)
    await g.action()
    await g.run(4.5)
    const f = fields[l.start.goal]
    // The Fourteeners fall to the south, everything else to the north.
    const way = l.area === 'high' ? -1 : 1
    await g.drop(f.x + 16 * way, f.z + 44 * way, 38)
    await g.run(0.4)
    await snap(l.picture, [[-15, 7, 10], [16, -3, -9], 58])
  }
  // Every run, just before one of its rings.
  const ways = [LINE, GORGE, NARROWS, BLUE, TUNNEL, ICEFALL, MONARCH, KNIFE],
    near = [2, 3, 2, 2, 5, 4, 2, 1]
  for (const [i, l] of levels('rings').entries()) {
    if (!want(l.picture)) continue
    await page.evaluate((i) => fallLineTest.race(i), i)
    await page.waitForTimeout(150)
    await jump()
    if (i === 4) {
      await g.follow(TUNNEL.before, true, 1.5)
      await g.fly(60, (s) => s.z < 500)
      await g.bore(TUNNEL.through)
      const s = await g.fly(200, '(s) => s.gates.next >= 5')
      await g.run(0.35)
      await snap(l.picture, [[-6, 1.6, 1.8], [14, -0.4, -1.2], 66], { ...(await g.state()), site: 'under the ice' })
      void s
      continue
    }
    await g.follow(ways[i], l.area === 'ice', i === 5 ? 1.5 : undefined)
    // Fifty metres or so in front of the ring.
    const [x, z] = await page.evaluate((k) => fallLineTest.gate(k), near[i])
    await g.fly(200, `(s) => Math.hypot(s.x - ${x}, s.z - ${z}) < 62`)
    await snap(l.picture, behind)
  }
}
