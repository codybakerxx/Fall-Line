// CHROME=... npm run play -- --script tools/bike-pictures.mjs --size desktop --detail high
// Ride through a real takeoff for each thumbnail, without the HUD.
import { writeFile } from 'node:fs/promises'
import { levels } from '../src/levels.js'

export default async g => {
  const { page } = g
  // FULL also leaves the uncropped action stills in the playtest folder.
  const full = !!process.env.FULL
  for (const i of [2, 1, 0]) {
    const {picture} = levels('bike')[i]
    if (process.env.ONLY && !process.env.ONLY.includes(picture)) continue
    if (full) {
      await page.setViewportSize({width: 1920, height: 1080})
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
    }
    await page.evaluate(i => fallLineTest.downhill(i), i)
    await g.press('KeyZ')
    let s = await g.run(10, s => s.phase !== 'bike' || s.bike.air > .14)
    if (i === 2) await g.press('Shift+ArrowUp')
    if (i === 1) await g.press('Shift+ArrowUp+ArrowRight')
    s = await g.run(i === 2 ? .32 : .26)
    console.log(picture, s.x, s.y, s.z, s.phase, s.bike?.s, s.bike?.air, s.bike?.trick, s.reason)
    const [eye, focus, fov] = [
      [[-3.3, -2.3, .58], [.5, 0, -.48], 42],
      [[1.94, 2.75, .48], [-.12, 0, -.22], 44],
      [[1.02, -4.05, .69], [-.34, 0, -.11], 41],
    ][i]
    const { url, original } = await page.evaluate(async ([eye, focus, fov, s, full]) => {
      const x = Math.sin(s.yaw), z = -Math.cos(s.yaw)
      const point = ([a, d, h]) => [s.x + x*a - z*d, s.y + h, s.z + z*a + x*d]
      const t = fallLineTest
      // Upload the relevant scenery at reduced resolution, then draw
      // a single full-resolution image after the trees and rock are ready.
      t.setQuality(.5)
      t.step()
      t.view(point(eye), point(focus), fov)
      await t.settle()
      t.setQuality(1)
      t.view(point(eye), point(focus), fov)
      const view = document.querySelector('#view')
      const c = document.createElement('canvas')
      c.width = 720
      c.height = 450
      const ctx = c.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      const w = view.height * 1.6
      ctx.drawImage(view, (view.width - w)/2, 0, w, view.height, 0, 0, 720, 450)
      return { url: c.toDataURL('image/webp', .86), original: full && view.toDataURL('image/png') }
    },[eye, focus, fov, s, full])
    if (original) await writeFile(g.out + '/' + picture + '.png', Buffer.from(original.split(',')[1], 'base64'))
    await writeFile('public/places/' + picture + '.webp', Buffer.from(url.split(',')[1], 'base64'))
  }
}
