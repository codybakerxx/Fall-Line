// Plays the real game in a headless browser and saves pictures of it.
// Works without a graphics card: flights are simulated without drawing, and
// only the requested pictures are rendered. See docs/playtest.md.
import assert from 'node:assert/strict'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { auditStorage } from './gpu-audit.mjs'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'
import { fields, starts } from '../src/world.js'
import { LINE, MONARCH, NARROWS, TUNNEL, bore, burrow, land, route, steer } from './ace.js'

const sizes = {
  desktop: { viewport: { width: 960, height: 540 } },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  portrait2x: { viewport: { width: 430, height: 725 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  landscape: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true },
}
const sites = starts.map(s => s.name)
const tiers = ['low', 'medium', 'high', 'ultra']

async function crashed(g) {
  let s = await g.run(30, (s) => s.impact !== null)
  assert.notEqual(s.impact, null, 'Never hit anything')
  await g.release('KeyW')
  await g.run(2, (s) => s.impact > 0.12)
  await g.shot('impact')
  await g.run(12, (s) => s.impact > 0.9)
  await g.shot('after impact')
  s = await g.run(30)
  assert.equal(s.screen, 'result', 'The crash never settled')
  await g.shot('result')
}

// Each scene starts from a fresh launch, so any of them can run alone.
const scenes = {
  async menus(g) {
    const settle = () => g.page.waitForTimeout(700)
    await settle()
    await g.shot('title')
    for (const [mode, label] of [['free', 'free play'], ['rings', 'checkpoints'], ['clock', 'time trial'], ['board', 'snowboard'], ['target', 'target landing'], ['foot', 'on foot']]) {
      const flight = !['board','foot'].includes(mode)
      await g.click('[data-activity=' + (flight ? 'flight' : mode) + ']')
      if (flight) await g.click('[data-mode=' + mode + ']')
      if (mode !== 'board') await g.click('#launch [data-area=fjord]')
      await g.click('[data-start="0"]')
      await settle()
      await g.shot(label)
      await g.click('#places')
      await settle()
      // Every tile has its picture.
      assert.deepEqual(
        await g.page.evaluate(() => [...document.querySelectorAll('#levels img')].filter((i) => i.complete && !i.naturalWidth).map((i) => i.src)),
        [],
      )
      await g.still(label + ' places')
      if (mode === 'free') {
        await g.click('#areas [data-area=red]')
        await settle()
        await g.still('red rim')
        await g.click('[data-sort=foot]')
        await settle()
        await g.still('red rim on foot')
        // Only the button starts anything, not the card around it.
        await g.click('.level h3')
        assert.equal((await g.state()).screen, 'select')
      }
      await g.click('#leave')
      assert.equal((await g.state()).screen, 'home')
      for (let i = 0; i < (flight ? 4 : mode === 'foot' ? 3 : 2); i++) await g.click('#prevStep')
    }
    await g.click('#settings')
    await g.shot('settings')
    await g.click('[data-tier="2"]')
    await g.shot('settings changed')
    await g.click('#back')
    await g.click('[data-activity=flight]')
    await g.click('[data-mode=free]')
    await g.click('#launch [data-area=ice]')
    await g.click('[data-start="0"]')
    await settle()
    await g.shot('icefall')
    await g.click('#enter')
    await g.page.waitForTimeout(200)
    const s = await g.state()
    assert.deepEqual([s.screen, s.site], ['play', 'North Icefall'])
    await g.pause()
    await settle()
    await g.still('pause')
    await g.click('#buttons button:has-text("Controls")')
    await settle()
    await g.still('controls')
  },
  async walk(g) {
    await g.launchpad()
    await g.shot('start')
    await g.hold('KeyW')
    const s = await g.run(8, (s) => s.ready)
    assert.ok(s.ready, 'Never reached the edge')
    await g.release('KeyW')
    await g.run(0.6)
    await g.shot('edge')
    await g.pause()
    await g.shot('paused')
  },
  // Stroll, sprint, turn, look around, then jump with nowhere to fall.
  async foot(g) {
    // The landing field by the village is the levellest ground there is.
    await g.page.goto(g.url.replace(/site=\d+/, 'site=3'))
    await g.page.waitForFunction(() => window.fallLineTest, null, { timeout: 180000 })
    await g.launchpad()
    const stick = (x, y) => g.page.evaluate(([x, y]) => fallLineTest.stick(x, y), [x, y])
    await stick(0, 0.5)
    const stroll = await g.run(1.5)
    await g.shot('stroll')
    await stick(0, 1)
    const sprint = await g.run(1.6)
    await g.shot('sprint')
    assert.ok(sprint.kmh > stroll.kmh * 2.5, 'A full push should sprint')
    await stick(0.8, 0.6)
    const turned = await g.run(0.6)
    assert.ok(turned.yaw > sprint.yaw + 0.5, 'The stick should turn the pilot')
    await g.shot('turning')
    await stick(0, 0)
    await g.run(0.8)
    await g.look(230, 20)
    const swung = await g.run(0.5)
    assert.ok(Math.abs(swung.look) > 0.8, 'Dragging should swing the camera')
    await g.shot('looking round')
    assert.ok(Math.abs((await g.run(4)).look) < 0.05, 'The camera should come back')
    // Look aside again and set off at once: he goes where the camera points.
    const before = await g.look(230, 0).then(() => g.run(0.5))
    await stick(0, 1)
    const after = await g.run(1)
    const off = Math.cos(after.yaw - (before.yaw + before.look))
    assert.ok(off > 0.98 && Math.abs(after.look) < 0.02, 'Forward should be where the camera looks')
    await g.shot('off where he looked')
    await g.dive()
    await stick(0, 0)
    await g.run(0.3)
    await g.shot('leap')
    let s = await g.run(4, (s) => s.phase === 'flop')
    assert.equal(s.phase, 'flop', 'A jump on level ground should be a belly flop')
    await g.run(0.25)
    await g.shot('belly flop')
    s = await g.run(8, (s) => s.phase === 'walk')
    assert.equal(s.phase, 'walk', 'Never got up again')
  },
  async glide(g) {
    await g.takeoff()
    await g.run(0.55)
    await g.shot('leap')
    let s = await g.run(9.5)
    assert.equal(s.phase, 'air')
    assert.ok(s.kmh > 100, 'Too slow for a glide: ' + s.kmh)
    await g.shot('gliding')
    await g.press('KeyC')
    await g.shot('helmet view')
  },
  // Jump, flip and roll on the grass, then flip off the cliff into a dive.
  async moves(g) {
    await g.launchpad()
    const stick = (x, y) => g.page.evaluate(([x, y]) => fallLineTest.stick(x, y), [x, y])
    await stick(0, 1)
    await g.run(8, (s) => s.ready)
    await g.action()
    await g.run(0.12)
    await g.action()
    let s = await g.run(0.36)
    assert.equal(s.phase, 'hop')
    await g.shot('flip off the edge')
    await g.action()
    s = await g.run(0.5)
    assert.equal(s.phase, 'air')
    await g.shot('into the dive')
    await stick(0, 0)
    await g.page.goto(g.url.replace(/site=\d+/, 'site=3'))
    await g.page.waitForFunction(() => window.fallLineTest, null, { timeout: 180000 })
    await g.launchpad()
    await stick(0, 1)
    await g.run(1.2)
    await g.action()
    await g.run(0.35)
    await g.shot('jump')
    s = await g.run(2, (s) => s.phase !== 'hop')
    assert.equal(s.phase, 'walk', 'A jump should end on his feet')
    await g.run(0.4)
    await g.roll()
    s = await g.run(0.36)
    assert.equal(s.phase, 'tumble')
    await g.shot('roll')
    assert.equal((await g.run(2, (s) => s.phase === 'walk')).phase, 'walk')
  },
  async stunts(g) {
    await g.takeoff()
    await g.run(12)
    await g.hold('KeyW')
    let s = await g.run(3)
    assert.ok(s.tuck > 0.68, 'The dive never tucked')
    await g.shot('tucked dive')
    await g.release('KeyW')
    await g.hold('KeyS')
    s = await g.run(4, (s) => s.climb > 3)
    assert.ok(s.climb > 3, 'Pulling up did not climb')
    await g.shot('climbing')
    await g.release('KeyS')
    await g.run(3)
    await g.hold('ShiftLeft', 'KeyA')
    s = await g.run(0.4)
    assert.equal(s.stunt, 'roll')
    await g.shot('barrel roll')
    // Still holding: over again, and into a backflip without letting go.
    s = await g.run(1.4)
    assert.equal(s.stunt, 'roll')
    await g.hold('KeyS')
    await g.run(0.5)
    await g.shot('corkscrew into a backflip')
    s = await g.run(1.6)
    assert.equal(s.stunt, 'backflip')
    await g.shot('backflips')
    await g.release('KeyA', 'KeyS')
    s = await g.run(2)
    assert.ok(!s.inverted && !s.stunt, 'Only straight down may leave him upside down')
    await g.hold('KeyS')
    await g.run(0.3)
    await g.release('ShiftLeft', 'KeyS')
    s = await g.run(1.5)
    assert.equal(s.inverted, true)
    await g.shot('upside down')
  },
  // The automatic pilot flies the whole mountain, through seven arches, and
  // puts the canopy down by the rings.
  async line(g) {
    await g.takeoff()
    await g.follow(LINE)
    for (const t of [5, 15, 23, 35, 51, 63, 79]) {
      const s = await g.fly(t)
      assert.equal(s.phase, 'air', s.reason)
      await g.shot(t + ' seconds')
    }
    let s = await g.fly(110)
    assert.ok(s.arches >= 5, 'Missed the arches: ' + s.arches)
    await g.action()
    s = await g.run(3)
    assert.equal(s.canopy, 1, 'The canopy did not open')
    await g.shot('canopy')
    s = await g.fly(200, (s) => s.clearance < 6)
    await g.shot('touching down')
    s = await g.fly(200)
    assert.equal(s.phase, 'landed', s.reason)
    await g.shot('landed')
    s = await g.run(14, (s) => s.screen === 'result')
    assert.ok(s.landing.points > 0, 'Missed the rings by ' + s.landing.miss)
    await g.shot('points')
  },
  // The ridge line, ring by ring, with the automatic pilot.
  async checkpoints(g) {
    await g.click('[data-activity=flight]')
    await g.click('[data-mode=rings]')
    await g.click('#launch [data-area=fjord]')
    await g.click('[data-start="0"]')
    await g.shot('choose a run')
    await g.click('#enter')
    await g.page.waitForTimeout(200)
    await g.hold('KeyW')
    await g.run(8, (s) => s.ready)
    await g.release('KeyW')
    await g.dive()
    await g.follow(LINE)
    await g.fly(9)
    await g.shot('first ring')
    let s = await g.fly(60, (s) => s.gates.made === 1)
    assert.equal(s.gates.made, 1, 'The first ring did not count')
    s = await g.fly(s.airtime + 0.25)
    await g.shot('through it')
    await g.look(260, 0)
    await g.fly(s.airtime + 0.4)
    await g.shot('looking away')
    s = await g.fly(110)
    assert.ok(s.gates.made >= 5, 'Only made ' + s.gates.made)
    await g.action()
    await g.run(3)
    s = await g.fly(200)
    assert.equal(s.phase, 'landed', s.reason)
    s = await g.run(16, (s) => s.screen === 'result')
    assert.equal(s.screen, 'result', 'The run should end with its points')
    await g.shot('points')
  },
  // Walk up to the gondola, ride it to the top and look out on the way.
  async gondola(g) {
    await g.page.goto(g.url.replace(/site=\d+/, 'site=3'))
    await g.page.waitForFunction(() => window.fallLineTest, null, { timeout: 180000 })
    await g.launchpad()
    await g.page.evaluate(() => {
      const t = fallLineTest.stations()[2],
        c = Math.cos(t.yaw),
        s = Math.sin(t.yaw),
        [x, z] = [t.x + 6.3 * c + 20 * s, t.z - 6.3 * s + 20 * c],
        yaw = Math.atan2(-s, c)
      fallLineTest.move({ x, z, y: fallLineTest.height(x, z) + 0.96, yaw, rig: yaw })
    })
    const use = async () => {
      await g.page.evaluate(() => fallLineTest.draw())
      await (g.touch ? g.click('#ride') : g.press('KeyE'))
      await g.page.waitForTimeout(80)
    }
    await g.run(0.2)
    await g.shot('valley station')
    await g.hold('KeyW')
    let s = await g.run(3.4)
    await g.release('KeyW')
    await g.shot('platform')
    const low = s.y
    await use()
    s = await g.run(1)
    assert.equal(s.phase, 'ride', 'Never got into a cabin')
    await g.shot('in the cabin')
    s = await g.run(90, (s) => s.ride.height > 16)
    await g.look(200, -20)
    await g.run(0.5)
    await g.shot('out of the window')
    await g.press('KeyC')
    await g.run(0.2)
    await g.shot('from outside')
    await g.press('KeyC')
    await use()
    s = await g.run(1)
    assert.equal(s.ride.stop, 1)
    assert.ok(s.y > low + 800, 'The middle station should be higher')
    s = await g.run(90, (s) => s.ride.stop < 0)
    await use()
    s = await g.run(1)
    assert.equal(s.ride.stop, 0)
    await use()
    s = await g.run(0.5)
    assert.equal(s.phase, 'walk', 'He should step out at the top')
    assert.ok(s.y > low + 1600)
    await g.shot('top station')
  },
  // Up the steps of a house, open the door with a tap, upstairs, balcony.
  async house(g) {
    await g.page.goto(g.url.replace(/site=\d+/, 'site=3'))
    await g.page.waitForFunction(() => window.fallLineTest, null, { timeout: 180000 })
    await g.launchpad()
    const H = await g.page.evaluate(() => fallLineTest.homes()[4]),
      c = Math.cos(H.yaw),
      s = Math.sin(H.yaw),
      at = (u, v) => [H.x + u * c + v * s, H.z - u * s + v * c]
    const place = (u, v, tu, tv) =>
      g.page.evaluate(
        ([[x, z], [tx, tz]]) => {
          const yaw = Math.atan2(tx - x, z - tz)
          fallLineTest.move({ x, z, y: fallLineTest.height(x, z) + 0.96, yaw, rig: yaw, speed: 0 })
        },
        [at(u, v), at(tu, tv)],
      )
    const face = (u, v) =>
      g.page.evaluate(([tx, tz]) => {
        const q = fallLineTest.state(),
          yaw = Math.atan2(tx - q.x, q.z - tz)
        fallLineTest.move({ yaw, rig: yaw })
      }, at(u, v))
    const go = async (u, v) => {
      const [x, z] = at(u, v)
      await face(u, v)
      await g.hold('KeyW')
      const q = await g.run(7, `(q) => Math.hypot(q.x - ${x}, q.z - ${z}) < 0.4`)
      await g.release('KeyW')
      await g.run(0.35)
      assert.ok(Math.hypot(q.x - x, q.z - z) < 0.5, 'Could not walk to ' + u + ', ' + v)
    }
    const { m, A, B, hw, hd } = H
    await place(m * (hw + 9), H.doorZ + 2.2, m * hw, H.doorZ)
    await g.run(0.2)
    await g.shot('house')
    await place(m * (hw + 6.5), H.doorZ, m * hw, H.doorZ)
    await g.hold('KeyW')
    let q = await g.run(3.2)
    await g.release('KeyW')
    q = await g.shot('front door')
    assert.equal((await g.state()).use, 'Open door')
    // Put a finger on it.
    const door = async (kind) => (await g.page.evaluate(() => fallLineTest.doors())).find((d) => d.house === H.i && d.kind === kind)
    const front = await door(0),
      [px, py] = await g.page.evaluate((p) => fallLineTest.spot(p), [front.at[0], front.y + 1.5, front.at[1]])
    await (g.touch ? g.page.touchscreen.tap(px, py) : g.page.mouse.click(px, py))
    await g.run(0.8)
    assert.equal((await door(0)).open, 1, 'A tap should open the door')
    await go(m * (A - 0.9), H.doorZ)
    assert.equal((await g.state()).house, H.i)
    await face(-m * 0.6, -B)
    await g.run(0.3)
    await g.shot('living room')
    await face(m * 1.4, B)
    await g.run(0.3)
    await g.shot('kitchen')
    await go(-m * (A - 0.47), -0.72)
    await go(-m * (A - 0.47), 3.7)
    q = await g.state()
    assert.ok(q.y - 0.96 - H.top > 2.6, 'He should be upstairs')
    await face(m * 1.5, -B)
    await g.run(0.3)
    await g.shot('loft')
    await go(-m * 0.3, B - 0.8)
    await face(0, hd)
    await g.run(0.2)
    await g.page.evaluate(() => fallLineTest.draw())
    await (g.touch ? g.click('#ride') : g.press('KeyE'))
    await g.run(0.8)
    assert.equal((await door(1)).open, 1, 'The balcony door should open')
    await go(0, hd + 0.45)
    await face(0, hd + 60)
    await g.run(0.3)
    await g.shot('balcony')
    assert.equal((await g.state()).house, null)
  },
  // Open the map, zoom in, put down a pin, start there, then drop in from above.
  async map(g) {
    await g.click('#homeMap')
    const { width, height } = g.page.viewportSize(),
      settle = () => g.page.evaluate(() => { for (let i = 0; i < 60; i++) fallLineTest.draw() }),
      tap = (x, y) => (g.touch ? g.page.touchscreen.tap(x, y) : g.page.mouse.click(x, y))
    await g.shot('all of it')
    await tap(width * 0.56, height * 0.42)
    await g.page.waitForSelector('#mapCard [data-go]')
    await g.shot('pin')
    await g.click('#nearer')
    await settle()
    await g.click('#nearer')
    await settle()
    await g.shot('closer')
    assert.ok(await g.page.locator('[data-go=foot]').count(), 'There should be room to stand')
    await g.click('[data-go=foot]')
    await g.page.waitForTimeout(150)
    let s = await g.state()
    assert.equal(s.screen, 'play')
    assert.equal(s.phase, 'walk')
    await g.run(0.5)
    await g.shot('standing there')
    await g.click('#cornerOpen')
    // It opens at a slant now: the middle of the picture is the ground he stands on.
    await tap(width * 0.42, height * 0.56)
    await g.page.waitForSelector('#mapCard:not([hidden]) [data-height="800"]')
    await g.click('[data-height="800"]')
    await g.click('[data-go=air]')
    await g.page.waitForTimeout(150)
    s = await g.state()
    assert.equal(s.phase, 'air')
    assert.ok(s.clearance > 700)
    s = await g.run(4)
    await g.shot('dropping in')
    assert.equal(s.phase, 'air')
  },
  // Whatever he is in the middle of, Start here takes him there. The clock of
  // the game runs on while the button is pressed, as it does for a player.
  async anywhere(g) {
    const tab = { Storegg: 'fjord', 'Red Rim': 'red', 'Monarch Peak': 'high', 'Ridge hut': 'fjord' }
    const there = async (name, from) => {
      const s = await g.state(),
        to = starts.find((q) => q.name === name)
      assert.equal(s.site, name, 'Start here from ' + from + ' left him at ' + s.site)
      assert.equal(s.screen, 'play', 'Start here from ' + from + ' ended on the screen ' + s.screen)
      assert.equal(s.impact, null)
      assert.ok(Math.hypot(s.x - to.x, s.z - to.z) < 60, 'Start here from ' + from + ' left him elsewhere')
      console.log('     from ' + from + ' to ' + name)
    }
    const press = async (selector) => {
      await g.page.evaluate(() => fallLineTest.hold(false))
      await g.click(selector)
      await g.page.waitForFunction(() => !document.getElementById('veil').classList.contains('drawn') && fallLineTest.state().screen !== 'between', null, { timeout: 60000 })
      await g.page.evaluate(() => fallLineTest.hold(true))
    }
    const card = async (name, from) => {
      if (await g.page.isVisible('#areas [data-area=' + tab[name] + ']')) await g.click('#areas [data-area=' + tab[name] + ']')
      await press('[aria-label="Start at ' + name + '"]')
      await there(name, from)
    }
    const button = (text) => g.click('#buttons button:has-text("' + text + '")')
    const change = async (name, from) => {
      if ((await g.state()).screen === 'play') await g.pause()
      await button('Places')
      await card(name, from)
    }
    await g.click('[data-activity=flight]')
    await g.click('[data-mode=free]')
    await g.click('#launch [data-area=fjord]')
    await g.click('[data-start="0"]')
    await g.click('#places')
    await card('Ridge hut', 'the home screen')
    await g.start('Storegg')
    await g.takeoff()
    await g.run(3)
    await change('Red Rim', 'the air')
    // Into the ground, and away while he lies there with the results due.
    await g.takeoff()
    let s = await g.run(200, (s) => s.impact !== null)
    await g.run(12, (s) => !document.getElementById('results').hidden)
    await change('Monarch Peak', 'where he fell')
    await g.takeoff()
    await g.run(200, (s) => s.impact !== null)
    s = await g.run(40)
    assert.equal(s.screen, 'result')
    await change('Storegg', 'the results of a crash')
    await g.takeoff()
    await g.run(200, (s) => s.impact !== null)
    await g.run(40)
    await button('Replay')
    await g.click('#finishReplay')
    await change('Ridge hut', 'a replay')
    // Down on the target, points on the screen.
    await g.start('Storegg')
    await g.takeoff()
    await g.follow(LINE)
    await g.fly(110)
    await g.action()
    await g.run(3)
    s = await g.fly(200)
    assert.equal(s.phase, 'landed', s.reason)
    s = await g.run(30)
    assert.equal(s.screen, 'result')
    await g.page.evaluate(() => fallLineTest.stick(0, 0))
    console.log('     ' + s.screen + ' ' + s.reason)
    await change('Monarch Peak', 'a landing')
    // On a run through the rings, by the map.
    await g.page.evaluate(() => fallLineTest.race(0))
    await g.page.waitForTimeout(200)
    await g.takeoff()
    await g.run(2)
    await g.click('#cornerOpen')
    await g.page.evaluate(() => fallLineTest.draw())
    await g.page.evaluate(() => [...document.querySelectorAll('.mark.start')].find((b) => b.textContent.includes('Red Rim')).click())
    await press('[data-go=start]')
    await there('Red Rim', 'a checkpoint run, by the map')
    assert.equal((await g.state()).gates, null)
    // Strapped to a board, up on a lift, and in a cabin.
    await g.start('The Bowl')
    await g.run(1)
    await change('Storegg', 'the snowboard')
    await g.start('Ski village')
    const [l] = await g.page.evaluate(() => fallLineTest.lifts())
    await g.page.evaluate((l) => fallLineTest.move({ x: l.x0 + l.ux * 2, z: l.z0 + l.uz * 2, y: fallLineTest.height(l.x0 + l.ux * 2, l.z0 + l.uz * 2) + 0.96 }), l)
    await g.use('Ride the lift')
    await g.run(5)
    assert.equal((await g.state()).phase, 'chair')
    await change('Ridge hut', 'the chairlift')
    await g.shot('arrived')
  },
  // Off Red Rim, down the canyon and over the falls, then a walk by the river.
  async canyon(g) {
    await g.page.goto(g.url.replace(/site=\d+/, 'site=10'))
    await g.page.waitForFunction(() => window.fallLineTest, null, { timeout: 180000 })
    await g.takeoff()
    await g.run(3)
    await g.shot('off the rim')
    await g.follow(NARROWS)
    for (const [t, label] of [[18, 'under the rim'], [31, 'into the narrows'], [44, 'under the bridge'], [57, 'the bend']]) {
      await g.fly(t)
      await g.shot(label)
    }
    let s = await g.fly(95, (s) => s.z < -2560)
    await g.shot('honeycomb')
    s = await g.fly(110, (s) => s.z < -3380)
    await g.shot('out of the tunnel')
    assert.equal(s.phase, 'air', s.reason)
    assert.ok(s.arches >= 5, 'arches: ' + s.arches)
    s = await g.fly(125, (s) => s.z < -3700)
    await g.action()
    await g.run(4)
    await g.shot('canopy')
    const to = async (x, z, tx, tz, label) => {
      await g.page.evaluate(([x, z, tx, tz]) => {
        const yaw = Math.atan2(tx - x, z - tz)
        fallLineTest.move({ x, z, y: fallLineTest.height(x, z) + 0.96, yaw, rig: yaw, speed: 0, mode: 'walk', f: null, touch: null, exploring: true, roaming: true })
      }, [x, z, tx, tz])
      await g.run(0.3)
      await g.shot(label)
    }
    await to(3150, -4250, 3420, -4500, 'red beach')
    await to(2709, -1664, 2709, -1764, 'fern canyon')
    await to(3265, -1752, 3265, -1852, 'the fins')
    await to(3572, 438, 3572, 338, 'the choir')
  },
  // Under the glacier and out at its mouth, then a look round the winter side.
  async winter(g) {
    await g.page.goto(g.url.replace(/site=\d+/, 'site=21'))
    await g.page.waitForFunction(() => window.fallLineTest, null, { timeout: 180000 })
    await g.takeoff()
    await g.run(3)
    await g.shot('off the crest')
    await g.follow(TUNNEL.before, true, 1.5)
    let s = await g.fly(40, (s) => s.z < 860)
    await g.shot('the cathedral')
    s = await g.fly(40, (s) => s.z < 500)
    await g.bore(TUNNEL.through)
    for (const [z, label] of [[175, 'the way in'], [-260, 'the fork'], [-690, 'blue light'], [-1470, 'the hall'], [-2040, 'round the column'], [-3005, 'the way out']]) {
      s = await g.fly(200, `(s) => s.z < ${z}`)
      assert.equal(s.phase, 'air', label + ': ' + s.reason)
      await g.shot(label)
    }
    await g.fly(200, (s) => s.z < -3085)
    await g.follow(TUNNEL.after, true)
    s = await g.fly(200, (s) => s.z < -3560)
    assert.equal(s.phase, 'air', s.reason)
    await g.shot('below the glacier')
    const to = async (x, z, tx, tz, label, inside = false) => {
      await g.page.evaluate(([x, z, tx, tz, inside]) => {
        const yaw = Math.atan2(tx - x, z - tz)
        fallLineTest.move({ x, z, y: (inside ? fallLineTest.floorIn(x, z) : fallLineTest.height(x, z)) + 0.96, yaw, rig: yaw, speed: 0, mode: 'walk', f: null, touch: null, exploring: true, roaming: true })
      }, [x, z, tx, tz, inside])
      await g.run(0.3)
      await g.shot(label)
    }
    await to(-3936, -1385, -3940, -1485, 'blue hall', true)
    await to(-3330, -4100, -3327, -4000, 'ski lift')
    await to(-3295, -1605, -3295, -1700, 'white forest')
    await to(-4586, -2190, -4516, -2262, 'frozen falls')
    await to(-3420, -4270, -3420, -4340, 'snow field')
  },
  // From the top of the Rockies through five holes in the rock to the target by
  // the lake, then on foot: into the water, over a bridge, past the mill.
  async fourteeners(g) {
    await g.start('Monarch Peak')
    await g.shot('monarch peak')
    await g.takeoff()
    await g.run(3)
    await g.shot('off the summit')
    await g.follow(MONARCH, 'south', 1.1)
    let s
    for (const [z, label] of [[2900, 'sapphire lake'], [3450, 'past the window'], [4300, 'spruce lake'], [5350, 'to the keyhole'], [5900, 'the great arch'], [6700, 'over the aspens']]) {
      s = await g.fly(200, `(s) => s.z > ${z}`)
      assert.equal(s.phase, 'air', label + ': ' + s.reason)
      await g.shot(label)
    }
    assert.ok(s.arches >= 5, 'arches: ' + s.arches)
    s = await g.fly(200, (s) => s.z > 6880)
    await g.action()
    await g.run(5)
    await g.shot('canopy')
    s = await g.fly(200)
    assert.equal(s.phase, 'landed', s.reason)
    await g.shot('landed')
    const to = async (x, z, tx, tz, label) => {
      await g.page.evaluate(([x, z, tx, tz]) => {
        const yaw = Math.atan2(tx - x, z - tz)
        fallLineTest.move({ x, z, y: fallLineTest.height(x, z) + 0.96, yaw, rig: yaw, speed: 0, mode: 'walk', f: null, touch: null, exploring: true, roaming: true })
      }, [x, z, tx, tz])
      await g.run(0.3)
      if (label) await g.shot(label)
    }
    // Out along the landing stage, and off the end of it.
    await g.page.evaluate(() => fallLineTest.stick(0, 0))
    await to(74, 7470, 40, 7470)
    await g.hold('KeyW')
    s = await g.run(20, (s) => s.x < 57)
    assert.ok(s.x < 57 && s.y > 1495.2, 'not on the boards: ' + s.x + ' ' + s.y)
    await g.shot('on the landing stage')
    await g.run(4)
    await g.action()
    s = await g.run(3, (s) => s.phase === 'crashed')
    assert.equal(s.reason, 'Water landing')
    await g.run(0.8)
    await g.release('KeyW')
    await g.shot('into the lake')
    for (const name of ['Trailhead', 'Old mill', 'Flower basin', 'Columbine Lake', 'Silver Basin']) {
      await g.start(name)
      await g.shot(name.toLowerCase())
    }
  },
  // Down from the top on the snowboard: powder, a table, a rail, a fall.
  async snowboard(g) {
    await g.start('The Bowl')
    let s = await g.state()
    assert.equal(s.phase, 'board')
    await g.shot('strapped in')
    s = await g.ride([[-3196, -535], [-3140, -640], [-3136, -770]], 5)
    s = await g.ride([[-3300, -560]], 0.9)
    assert.ok(s.board.deep > 0.9 && s.kmh > 20, 'no powder')
    await g.shot('powder')
    await g.start('Terrain park')
    await g.pause()
    await g.parkLine('jumps')
    // The old diagonal approach could graze a jump and take the flip
    // picture on the ground. Ride the large kicker and verify the trick.
    s = await g.run(25, s => s.z < -1708 && s.board?.air > 0.12)
    assert.ok(s.board?.air > 0.12 && s.z > -1716, 'missed L takeoff')
    await g.page.evaluate(() => fallLineTest.stick(0, -1))
    s = await g.run(1, s => s.board?.flip > 3)
    assert.ok(s.board?.air && Math.abs(s.board.flip - Math.PI) < 0.3, 'not inverted')
    await g.shot('backflip')
    await g.run(0.8, s => s.board?.flip > 5.2)
    await g.page.evaluate(() => fallLineTest.stick(0, 0))
    s = await g.run(4, s => !s.board?.air)
    assert.equal(s.phase, 'board', s.reason)
    assert.match(s.combo.names.join(' '), /Backflip/)
    await g.run(0.5)
    await g.shot('landed')
    await g.page.evaluate(() => fallLineTest.board({ x: -3144, z: -1578, yaw: 0, speed: 9 }))
    s = await g.ride([[-3144, -1596], [-3144, -1622]], 4, { until: (s) => s.board.rail })
    assert.equal(s.board.rail, 'Kink rail')
    s = await g.ride([[-3144, -1622]], 0.4)
    await g.shot('kink rail')
    // Aim at an actual 7.8 m tree present on Low through Ultra. Steering
    // across a whole forest used to depend on the exact radius of the turns.
    await g.page.evaluate(() => {
      fallLineTest.stick(0, 0)
      fallLineTest.board({ x: -3458.67, z: -1832, yaw: 0, speed: 15 })
    })
    s = await g.run(1, (s) => s.phase === 'crashed')
    assert.equal(s.phase, 'crashed', 'He passed through the tree')
    assert.equal(s.reason, 'Hit something solid')
    assert.ok(Math.hypot(s.x + 3458.67, s.z + 1838.25) < 1, 'He missed the trunk')
    await g.run(1.5)
    await g.shot('down')
    s = await g.run(8, (s) => s.phase === 'board')
    assert.equal(s.phase, 'board', 'He stays down')
    await g.shot('up again')
  },
  // Up on the lift, into the lodge, and what the map makes of it all.
  async resort(g) {
    await g.start('Ski village')
    await g.page.evaluate(() => {
      const l = fallLineTest.lifts()[0],
        yaw = Math.atan2(l.ux, -l.uz)
      const [x, z] = [l.x0 + l.ux * 4 - l.uz * 5, l.z0 + l.uz * 4 + l.ux * 5]
      fallLineTest.move({ x, z, y: fallLineTest.height(x, z) + 0.96, yaw, rig: yaw, speed: 0 })
    })
    await g.run(0.3)
    await g.shot('at the lift')
    await g.use('Ride the lift')
    let s = await g.state()
    assert.equal(s.phase, 'chair')
    await g.run(60)
    await g.shot('on the way up')
    await g.use('Skip to the top')
    s = await g.run(2)
    assert.notEqual(s.phase, 'chair')
    await g.start('Ski lodge')
    const inside = (u, v, y, yaw) =>
      g.page.evaluate(([u, v, y, yaw]) => {
        const H = fallLineTest.homes().at(-1)
        fallLineTest.move({ x: H.x + u, z: H.z + v, y: H.top + y + 0.96, yaw, rig: yaw, speed: 0 })
      }, [u, v, y, yaw])
    await g.shot('the lodge')
    await inside(-10.6, 1.2, 0, Math.PI / 2)
    await g.run(0.3)
    await g.use('Open door')
    await g.run(1)
    await g.hold('KeyW')
    s = await g.run(4, (s) => s.house !== null)
    await g.run(1.4)
    await g.release('KeyW')
    assert.notEqual(s.house, null, 'The door is shut')
    await g.shot('in at the door')
    for (const [label, ...at] of [['by the fire', 0, 5.6, 0, 0], ['at the bar', 4.7, -4.3, 0, 0], ['up on the gallery', -1.9, -3.2, 3.15, Math.PI], ['on the deck', -3.4, 13.4, 0, 2.4]]) {
      await inside(...at)
      await g.run(0.4)
      await g.shot(label)
    }
  },
  // Land short of the target, pack the parachute and walk on.
  async landing(g) {
    await g.takeoff()
    await g.run(4)
    await g.action()
    await g.run(4)
    await g.drop(294, -4570, 45)
    await g.hold('KeyW')
    const dive = await g.run(1.4)
    assert.ok(dive.kmh > 75, 'A dive should gain speed')
    await g.shot('canopy dive')
    await g.release('KeyW')
    await g.run(30, (s) => s.clearance < 2.6)
    await g.hold('KeyS')
    let s = await g.run(8, (s) => s.phase !== 'air')
    await g.release('KeyS')
    assert.equal(s.phase, 'landed', 'A flared landing should be on his feet: ' + s.reason)
    await g.shot('touchdown')
    await g.run(8, (s) => s.packed[0] > 0.6)
    await g.shot('canopy falls')
    await g.run(8, (s) => s.packed[1] > 0.45)
    await g.shot('hauling in')
    await g.run(8, (s) => s.packed[2] > 0.4)
    await g.shot('into the pack')
    s = await g.run(8, (s) => s.phase === 'walk')
    assert.equal(s.phase, 'walk', 'He should walk on after packing')
    await g.hold('KeyW')
    assert.ok((await g.run(1.5)).kmh > 9, 'Walking should work after a landing')
    await g.shot('walking on')
    await g.release('KeyW')
  },
  // Straight in on the rings: the flight ends with points.
  async target(g) {
    await g.takeoff()
    await g.run(4)
    await g.action()
    await g.run(4)
    await g.drop(256, -4585, 25)
    await g.run(1.2)
    await g.shot('final approach')
    await g.run(30, (s) => s.clearance < 2.2)
    await g.hold('KeyS')
    const s = await g.run(9, (s) => s.phase !== 'air')
    await g.release('KeyS')
    assert.ok(s.landing?.points > 0, 'Missed the target')
    await g.shot('on the rings')
    // He packs the parachute first, then the points come up.
    const packing = await g.run(9, (s) => s.packed[1] > 0.4)
    assert.equal(packing.screen, 'play', 'The points came before he had packed')
    await g.shot('packing on the target')
    assert.equal((await g.run(12)).screen, 'result', 'A landing on the target ends the flight')
    await g.shot('points')
    await g.page.getByText('Walk around').click()
    assert.equal((await g.run(3, (s) => s.phase === 'walk')).phase, 'walk')
  },
  // Glide on without ever opening the canopy, then watch it back.
  async crash(g) {
    await g.takeoff()
    await g.run(12)
    await g.hold('KeyW')
    await g.run(60, (s) => s.clearance < 25)
    await g.release('KeyW')
    await g.run(60, (s) => s.clearance < 12)
    await g.shot('before impact')
    await crashed(g)
    await g.still('results')
    await g.press('KeyV')
    const s = await g.state()
    assert.equal(s.screen, 'replay')
    assert.ok(s.recorded > 8, 'The replay is too short')
    // The replay opens 1.35 s before contact. Pause, then step past it.
    await g.press('Space')
    for (let i = 0; i < 60; i++) await g.press('ArrowRight')
    await g.shot('replay')
  },
  // A hands-off glide clears the forest. Tuck over the fjord to end in it.
  async water(g) {
    await g.takeoff()
    await g.run(130, (s) => s.z < -4990)
    await g.hold('KeyW')
    await g.run(30, (s) => s.y < 45)
    await g.shot('before impact')
    await crashed(g)
  },
  // Everything above steps the clock by hand. Let the normal loop run too.
  async live(g) {
    await g.launchpad()
    const before = (await g.state()).clock
    let after = before
    // High and Ultra need several seconds a frame without a graphics card.
    for (let i = 0; i < 4 && after <= before + 0.1; i++) {
      await g.live(detail > 1 ? 16 : 4)
      after = (await g.state()).clock
    }
    assert.ok(after > before + 0.1, 'The normal game loop is not running')
    if (detail > 1) return
    // Each way of getting about has lines of its own in that loop: an error in one
    // of them stops the picture while the clock runs on. So the display has to
    // follow, and he has to get somewhere.
    const rides = async (name, gear, snow = 'groomed') => {
      await g.start(name)
      if (gear) await g.page.evaluate(([k, s]) => (fallLineTest.gear(k), fallLineTest.snow(s)), [gear, snow])
      const from = await g.state(),
        shown = () => g.page.evaluate(() => +document.querySelector('#spd').textContent)
      for (let i = 0; i < 6; i++) {
        await g.live(2)
        const s = await g.state()
        if (Math.hypot(s.x - from.x, s.z - from.z) > 4 && (await shown()) > 0) return
      }
      assert.fail(name + (gear ? ' on ' + gear : '') + ': the picture stands still')
    }
    await rides('Resort summit', 'ski')
    await rides('Resort summit', 'board', 'hard')
    await rides('The Bowl', 'ski', 'powder')
    await g.start('Ski lodge')
    await g.live(3)
  },
}

const formations = JSON.parse(await readFile('public/world/stone.json', 'utf8')).formations
const places = JSON.parse(await readFile('public/world/places.json', 'utf8'))
const field = { x: 255, z: -4640 }

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    size: { type: 'string', default: 'desktop' },
    detail: { type: 'string', default: 'low' },
    site: { type: 'string', default: '0' },
    out: { type: 'string', default: 'shots' },
    script: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
})
if (opt.help) {
  console.log(
    [
      'npm run play                          every scene',
      'npm run play -- line crash            only these scenes',
      '  --size ' + Object.keys(sizes).join('|'),
      '  --detail ' + tiers.join('|'),
      '  --site 0..' + (sites.length - 1) + '                       start number, e.g. 31 for Terrain park',
      '  --out shots                         folder for the pictures, emptied first',
      '  --script my-scene.mjs               play a file that exports default async (g) => {}',
      '',
      'Scenes: ' + Object.keys(scenes).join(', '),
    ].join('\n'),
  )
  process.exit()
}
const site = Number(opt.site),
  detail = tiers.indexOf(opt.detail)
assert.ok(sizes[opt.size], 'Unknown size: ' + opt.size)
assert.ok(detail >= 0, 'Unknown detail: ' + opt.detail)
assert.ok(sites[site], 'Unknown site: ' + opt.site)
for (const name of positionals) assert.ok(scenes[name], 'Unknown scene: ' + name)
const queue = positionals.length
  ? positionals.map((name) => [name, scenes[name]])
  : opt.script
    ? []
    : Object.entries(scenes)
if (opt.script)
  queue.push(['script', (await import(pathToFileURL(resolve(opt.script)).href)).default])

// Only clear pictures from an earlier run, never a folder of something else.
const out = resolve(opt.out)
await mkdir(out, { recursive: true })
try {
  const old = JSON.parse(await readFile(resolve(out, 'shots.json'), 'utf8'))
  for (const { file } of old)
    if (/^[\w-]+\.png$/.test(file)) await rm(resolve(out, file), { force: true })
} catch {}

const outDir = 'node_modules/.cache/fall-line-harness' + (process.env.PLAY_CACHE ?? '')
await build({
  mode: 'harness',
  base: './',
  logLevel: 'error',
  build: { outDir, emptyOutDir: true, chunkSizeWarningLimit: 4000 },
})
const server = await preview({
  build: { outDir },
  logLevel: 'error',
  preview: { host: '127.0.0.1', port: 4391 },
})
const url = server.resolvedUrls.local[0] + '?detail=' + detail + '&site=' + site + (process.env.PLAY_OPTIONS ? '&' + process.env.PLAY_OPTIONS : '')

async function browser() {
  const args = [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ]
  if (process.env.CHROME) return chromium.launch({ executablePath: process.env.CHROME, args })
  let problem
  for (const channel of [undefined, 'chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel, args })
    } catch (e) {
      problem ??= e
    }
  }
  throw Error('No browser found. Run: npx playwright-core install chromium\n' + problem.message)
}

function player(page, scene, shots) {
  const touch = !!sizes[opt.size].hasTouch
  const call = (name, ...args) =>
    page.evaluate(([name, args]) => window.fallLineTest[name](...args), [name, args])
  async function save(label, state) {
    const file =
      String(shots.length + 1).padStart(2, '0') +
      '-' +
      (scene + ' ' + label).toLowerCase().replace(/[^a-z0-9]+/g, '-') +
      '.png'
    // Button transitions run on the real clock. Skip to their end state.
    await page.screenshot({ path: resolve(out, file), animations: 'disabled', timeout: 240000 })
    shots.push({ file, scene, label, state })
    console.log('  ' + file)
    return state
  }
  const g = {
    page,
    url,
    out,
    touch,
    state: () => call('state'),
    // After fast-forwarding, check for bare paper while the renderer fetches
    // terrain under the trail markings on the small map.
    cornerPainted: () => page.evaluate(() => {
      const c = document.querySelector('#cornerOpen canvas')
      const pixels = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      let bare = 0
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] === 223 && pixels[i+1] === 230 && pixels[i+2] === 228) bare++
      }
      return bare < c.width * c.height * .05
    }),
    // Runs game time without drawing. `until` runs in the page, so it can
    // only use the state it is given.
    run: (seconds, until) =>
      page.evaluate(
        ([seconds, until]) =>
          window.fallLineTest.advance(seconds, until && (0, eval)('(' + until + ')')),
        [seconds, until?.toString()],
      ),
    async hold(...keys) {
      for (const k of keys) await page.keyboard.down(k)
    },
    async release(...keys) {
      for (const k of keys) await page.keyboard.up(k)
    },
    press: (key) => page.keyboard.press(key),
    click: (selector) => (touch ? page.tap(selector) : page.click(selector)),
    // Refresh the labels and buttons before touching one of them. On foot the
    // big button jumps, flips and dives; `dive` always goes arms first.
    async action() {
      if (!touch) return g.press('Space')
      await call('draw')
      await page.tap('#jump')
    },
    async dive() {
      if (!touch) return g.press('KeyX')
      await call('draw')
      await page.tap('#dive')
    },
    // Roll is still available on the keyboard and controller.
    roll: () => g.press('KeyQ'),
    // Look from anywhere: [x, y, z], [x, y, z], field of view.
    view: (...args) => call('view', ...args),
    async still(label, state) {
      await page.evaluate(() => new Promise(requestAnimationFrame))
      return save(label, state ?? await g.state())
    },
    // Drag the view with a finger or the mouse.
    async look(dx, dy) {
      const { width, height } = sizes[opt.size].viewport
      const from = [width * 0.5 - dx / 2, height * 0.42 - dy / 2]
      if (!touch) {
        await page.mouse.move(...from)
        await page.mouse.down()
        await page.mouse.move(from[0] + dx, from[1] + dy, { steps: 6 })
        await page.mouse.up()
        return
      }
      const cdp = await page.context().newCDPSession(page)
      const send = (type, k) =>
        cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: k === null ? [] : [{ x: from[0] + dx * k, y: from[1] + dy * k, id: 7 }],
        })
      await send('touchStart', 0)
      for (let k = 1; k <= 6; k++) await send('touchMove', k / 6)
      await send('touchEnd', null)
      await cdp.detach()
    },
    pause: () => g.click('#menu'),
    async parkLine(key) {
      await g.click('#buttons button:has-text("Park lines")')
      await g.click('#parkLines [data-line=' + key + ']')
    },
    // Begin at a place by its name, on the board where that is how it starts.
    async start(name) {
      const k = starts.findIndex((s) => s.name === name)
      assert.ok(k >= 0, name)
      await page.goto(url.replace(/site=\d+/, 'site=' + k))
      await page.waitForFunction(() => window.fallLineTest, null, { timeout: 180000 })
      await g.launchpad()
      await g.run(0.1)
    },
    // Press the button that offers to do something here.
    async use(label) {
      await call('draw')
      assert.equal((await g.state()).use, label)
      if (touch) await page.tap('#ride')
      else await page.keyboard.press('KeyE')
      await page.waitForTimeout(700)
    },
    // Steer the snowboard towards one point after another. In the air `spin`
    // and `flip` hold the stick, `pop` is where he winds up and lets go.
    ride: (points, seconds, { pop, spin = 0, flip = 0, until } = {}) =>
      page.evaluate(
        ([points, seconds, pop, spin, flip, until]) => {
          const T = fallLineTest,
            done = until ? (0, eval)('(' + until + ')') : () => false
          let i = 0,
            s = T.state()
          for (let n = Math.round(seconds * 60); n > 0 && s.phase === 'board' && !done(s); n--) {
            while (i < points.length - 1 && Math.hypot(points[i][0] - s.x, points[i][1] - s.z) < 9) i++
            const off = Math.atan2(points[i][0] - s.x, s.z - points[i][1]) - s.yaw
            if (s.board.air > 0.05) T.stick(spin, flip)
            else T.stick(Math.max(-1, Math.min(1, 2.2 * Math.atan2(Math.sin(off), Math.cos(off)))), 0)
            T.load(!!pop && s.board.air === 0 && Math.hypot(pop[0] - s.x, pop[1] - s.z) < pop[2])
            s = T.advance(1 / 60)
          }
          T.stick(0, 0)
          T.load(false)
          return s
        },
        [points, seconds, pop, spin, flip, until?.toString()],
      ),
    async launchpad() {
      if ((await g.state()).screen === 'home') await g.click('#enter')
      await page.waitForFunction(() => fallLineTest.state().screen !== 'between')
      assert.equal((await g.state()).screen, 'play')
    },
    async takeoff() {
      await g.launchpad()
      await g.hold('KeyW')
      const s = await g.run(8, (s) => s.ready)
      assert.ok(s.ready, 'Never reached the edge')
      await g.dive()
      await g.release('KeyW')
      assert.equal((await g.state()).phase, 'air')
    },
    // Carry on with the same flight somewhere else, this high over the ground.
    drop: (x, z, height) =>
      page.evaluate(([x, z, h]) => fallLineTest.move({ x, z, y: fallLineTest.height(x, z) + h }), [x, z, height]),
    // Hand the stick to tools/ace.js. Waypoints are listed there.
    follow: (picks, white = false, steep) =>
      page.evaluate(
        ([way, field, steer, land]) => {
          const fly = (0, eval)('(' + steer + ')'),
            down = (0, eval)('(' + land + ')'),
            memory = {},
            T = window.fallLineTest
          window.ace = (s) => {
            if (s.phase !== 'air') return true
            if (!s.canopy && s.airtime > 8 && s.y < 230 && s.clearance < 165) return T.stick(0, 0), true
            T.stick(...(s.canopy ? down(s, field) : fly(s, way, T.height, memory)))
            return s.airtime >= window.stopAt || window.stopIf(s)
          }
        },
        [route(formations, picks, steep), white === 'south' ? fields[3] : white ? { x: -3420, z: -4340 } : field, steer.toString(), land.toString()],
      ),
    // The same through the tunnels, named in the order he takes them.
    bore: (names) =>
      page.evaluate(
        ([line, columns, burrow]) => {
          const dig = (0, eval)('(' + burrow + ')'),
            memory = {},
            T = window.fallLineTest
          window.ace = (s) => {
            if (s.phase !== 'air' || memory.i >= line.length - 1) return true
            T.stick(...dig(s, line, memory, columns))
            return s.airtime >= window.stopAt || window.stopIf(s)
          }
        },
        [bore(places.tunnels, names), places.columns, burrow.toString()],
      ),
    // Fly on to a moment, or until something happens.
    async fly(airtime, until) {
      await page.evaluate(
        ([t, until]) => {
          window.stopAt = t
          window.stopIf = until ? (0, eval)('(' + until + ')') : () => false
        },
        [airtime, until?.toString()],
      )
      return g.run(300, 'window.ace')
    },
    async live(seconds) {
      await call('hold', false)
      await page.waitForTimeout(seconds * 1000)
      await call('hold', true)
    },
    async shot(label) {
      // Two passes let shadows and streamed detail settle at the new position.
      await call('draw')
      await call('settle')
      await page.evaluate(() => new Promise(requestAnimationFrame))
      await call('draw')
      return save(label, await g.state())
    },
  }
  return g
}

async function sheet(b, shots) {
  const { width, height } = sizes[opt.size].viewport
  const cell = width > height ? 480 : 260
  const across = Math.min(shots.length, width > height ? 3 : 5)
  const tiles = await Promise.all(
    shots.map(async ({ file, scene, label }) => {
      const data = (await readFile(resolve(out, file))).toString('base64')
      return `<figure><img src="data:image/png;base64,${data}"><figcaption>${scene} · ${label}</figcaption></figure>`
    }),
  )
  const page = await b.newPage({ viewport: { width: across * (cell + 12) + 12, height: 400 } })
  await page.setContent(
    `<style>body{margin:12px;background:#122536;color:#fff;font:15px sans-serif;display:grid;gap:12px;
    grid-template-columns:repeat(${across},${cell}px)}figure{margin:0}img{width:100%;display:block}
    figcaption{padding:6px 2px}</style>${tiles.join('')}`,
  )
  await page.screenshot({ path: resolve(out, 'sheet.png'), fullPage: true })
}

const shots = [],
  failures = []
let b
try {
  b = await browser()
  console.log([sites[site], opt.detail, opt.size].join(' · '))
  for (const [name, play] of queue) {
    const began = performance.now()
    const context = await b.newContext(sizes[opt.size])
    const page = await context.newPage()
    if (process.env.GPU_AUDIT) await page.addInitScript(auditStorage)
    // On software WebGL, flushing the previous scene on a full reload
    // can itself exceed the browser's 30 s default. Keep the movement
    // deadlines separate so a stopped game still fails the live check.
    if (process.env.PLAY_TIMEOUT) page.setDefaultTimeout(Number(process.env.PLAY_TIMEOUT))
    page.setDefaultNavigationTimeout(180000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
    })
    const g = player(page, name, shots)
    try {
      await page.goto(url)
      await page.waitForFunction(
        () => window.fallLineTest || !document.getElementById('recover').hidden,
        null,
        { timeout: Number(process.env.PLAY_TIMEOUT) || 180000 },
      )
      if (!(await page.evaluate(() => !!window.fallLineTest)))
        throw Error(await page.textContent('#progress'))
      await play(g)
      if (process.env.GPU_AUDIT) {
        const report = await page.evaluate(() => window.reportStorage())
        await writeFile(resolve(out, name + '-gpu.json'), JSON.stringify(report, null, 2))
        console.log('Estimated WebGL storage (MiB)', Math.round(report.live / 1048576), 'peak', Math.round(report.peak / 1048576))
      }
    } catch (e) {
      errors.push(e.message)
      await g.shot('failed').catch(() => {})
    }
    await context.close()
    const took = ((performance.now() - began) / 1000).toFixed(0) + ' s'
    if (errors.length) failures.push(name)
    console.log((errors.length ? 'FAIL ' : 'ok   ') + name + ' (' + took + ')')
    for (const e of new Set(errors)) console.log('     ' + e)
  }
  await writeFile(resolve(out, 'shots.json'), JSON.stringify(shots, null, 2) + '\n')
  if (shots.length) await sheet(b, shots)
} finally {
  await b?.close()
  await server.close()
}
console.log(shots.length + ' pictures in ' + out)
if (failures.length) {
  console.error('Failed: ' + failures.join(', '))
  process.exitCode = 1
}
