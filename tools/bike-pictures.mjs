// CHROME=... npm run play -- --script tools/bike-pictures.mjs --size desktop --detail high
// Ride through a real takeoff for each thumbnail, without the HUD.
import { writeFile } from 'node:fs/promises'
import { levels } from '../src/levels.js'

export default async g => {
  const { page } = g
  for (const [i, { picture }] of levels('bike').entries()) {
    await page.evaluate(i => fallLineTest.downhill(i), i)
    await g.press('KeyZ')
    let s = await g.run(10, s => s.phase !== 'bike' || s.bike.air > .14)
    if (i === 2) await g.press('Shift+ArrowUp')
    if (i === 1) await g.press('Shift+ArrowUp+ArrowRight')
    s = await g.run(i === 2 ? .32 : .26)
    console.log(picture, s.x, s.y, s.z, s.phase, s.bike?.s, s.bike?.air, s.bike?.trick, s.reason)
    const [eye, focus, fov] = [
      [[-3.3, -2.3, .58], [.5, 0, -.48], 42],
      [[2.6, 2, .38], [-.3, 0, -.17], 43],
      [[.95, 3.7, .8], [.45, 0, .12], 41],
    ][i]
    const url = await page.evaluate(async ([eye, focus, fov, s]) => {
      const x = Math.sin(s.yaw), z = -Math.cos(s.yaw)
      const point = ([a, d, h]) => [s.x + x*a - z*d, s.y + h, s.z + z*a + x*d]
      const t = fallLineTest
      t.step()
      await t.settle()
      for(let j = 0; j < 2; j++) t.view(point(eye), point(focus), fov)
      const view = document.querySelector('#view')
      const c = document.createElement('canvas')
      c.width = 720
      c.height = 450
      const ctx = c.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      const w = view.height * 1.6
      ctx.drawImage(view, (view.width - w)/2, 0, w, view.height, 0, 0, 720, 450)
      return c.toDataURL('image/webp', .86)
    },[eye, focus, fov, s])
    await writeFile('public/places/' + picture + '.webp', Buffer.from(url.split(',')[1], 'base64'))
  }
}
