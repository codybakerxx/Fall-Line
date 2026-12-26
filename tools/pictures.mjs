// Takes the small pictures the menus show, in the game itself, and writes them
// to public/places. Run it after the land has changed:
//   npm run play -- --script tools/pictures.mjs --size desktop --detail high
// To redo a few of them, name them: ONLY=storegg,mode-free npm run play -- ...
import { mkdir, writeFile } from 'node:fs/promises'
import { fields, starts } from '../src/world.js'
import { kindOf, levels, slug } from '../src/levels.js'
import { BLUE, ICEFALL, KNIFE, LINE, MONARCH, NARROWS, TUNNEL } from './ace.js'

const W = 480,
  H = 300,
  folder = new URL('../public/places/', import.meta.url),
  only = process.env.ONLY?.split(',')
const GORGE = [0, 1, [230, -1500, 34], [157, -1764, 24], [95, -2100, 30], [70, -2400, 34], 8, 9, [372, -3697, 34], [470, -3860, 34], [534, -4024, 34]]
// Camera and what it looks at, both from him: ahead, to his right, up.
const behind = [[-6.5, 2.8, 2.6], [12, -0.6, -3.4], 58],
  walker = [[-4.6, 1.9, 1.3], [16, -1.2, 0.4], 58],
  rider = [[6.2, -3.4, 1.5], [-1.5, 0.4, 0.1], 50]
const special = {
  'fjord-village': [[-9, 3, 3.4], [30, -1.5, -1], 56],
  'red-beach': [[-7, 2.6, 2.6], [30, -4, -1], 56],
  'snow-field': [[-9, 3, 3.6], [30, 0, -2], 56],
  'ski-lodge': [[-7.5, 2.2, 1.6], [24, 1.5, 1.2], 58],
  'lift-station': [[-4.4, -1.8, 1.2], [20, 3, 3], 62],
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
        return c.toDataURL('image/webp', 0.8)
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
  await page.setViewportSize({ width: 960, height: 600 })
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
      await page.evaluate(() => fallLineTest.stick(-0.9, 0))
      await g.run(0.9)
      await page.evaluate(() => fallLineTest.stick(0, 0))
    } else if (s.inside) await g.run(0.2)
    else {
      await g.hold('KeyW')
      await g.run(0.7)
      await g.release('KeyW')
    }
    await snap(name, special[name] ?? { cliff: behind, sky: behind, board: rider, foot: walker }[kind])
  }
  // Under the canopy, over each target.
  for (const l of levels('target').filter((l) => l.start.air)) {
    if (!want(l.picture) && !(l.area === 'fjord' && want('mode-target'))) continue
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
    if (l.area === 'fjord') await snap('mode-target', [[-10, -5, 15], [14, 1.5, -14], 62])
  }
  // Every run, just before one of its rings.
  const ways = [LINE, GORGE, NARROWS, BLUE, TUNNEL, ICEFALL, MONARCH, KNIFE],
    near = [2, 3, 2, 2, 5, 4, 2, 1]
  for (const [i, l] of levels('rings').entries()) {
    const also = { 0: 'mode-rings', 2: 'mode-clock' }[i]
    if (!want(l.picture) && !want(also)) continue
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
    if (also) await snap(also, i ? [[5.5, -3.4, 0.5], [-3, 0.6, 0.4], 62] : [[-8, 3.4, 2.4], [14, -0.4, -1.6], 54])
  }
  // The ways to play and the sides of the mountain.
  const by = async (name, start, ready, view) => {
    if (!want(name)) return
    await go(starts.findIndex((s) => s.name === start))
    await ready()
    await snap(name, view)
  }
  const fall = (seconds) => async () => {
    await jump()
    await g.run(seconds)
  }
  await by('mode-free', 'East wall', fall(3.2), [[-4, -2.3, 1.3], [10, 1.4, -1.9], 58])
  await by('mode-board', 'The Bowl', async () => {
    await g.run(4.2)
    await page.evaluate(() => fallLineTest.stick(0.95, 0))
    await g.run(0.9)
    await page.evaluate(() => fallLineTest.stick(0, 0))
  }, [[4.4, 2.6, 1.0], [-1, -0.3, -0.1], 52])
  await by('mode-foot', 'Fern canyon', () => g.run(0.5), [[-5, 2.2, 1.5], [16, -0.6, 0.8], 60])
  await by('area-fjord', 'Last cliff', fall(5), [[-9, 4, 4], [16, 2, -6], 62])
  await by('area-red', 'Canyon edge', fall(4), [[-9, 4, 4], [16, -2, -7], 62])
  await by('area-high', 'Monarch Peak', fall(9), [[-10, 4, 4], [16, 1, -4.4], 62])
  await by('area-ice', 'Frozen falls', () => g.run(0.5), [[-6, 2.5, 1.8], [16, -0.6, 1.5], 60])
}
