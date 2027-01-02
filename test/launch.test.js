import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync } from 'node:fs'
import { launchMenu, launches, objectives, previousStep } from '../src/launch.js'
import { areas, levels } from '../src/levels.js'
import { lines } from '../src/park.js'
import { clock } from '../src/menus.js'

const menu = (step, mode = 'free', shown = launches(mode)[0]) =>
  launchMenu({ step, mode, shown, area: shown.area, height: () => '100 m', best: () => '', profile: () => '',
    equipment: 'ski', line: shown.name === 'Terrain park' ? lines.at(-1) : null, lines })

test('every ordinary start belongs to one playable activity, with no walking starts in snow sports', () => {
  const all = ['free', 'board', 'foot'].flatMap(mode => launches(mode).map(l => l.name))
  assert.deepEqual(all.sort(), levels('free').map(l => l.name).sort())
  assert.ok(launches('board').every(l => l.start.board && l.area === 'ice'))
  assert.ok(launches('free').every(l => ['sky','cliff'].includes(l.kind)))
  assert.ok(launches('foot').every(l => l.kind === 'foot'))
})

test('home offers four activities, a direct start and honest coming-soon labels', () => {
  const html = menu('activity')
  assert.equal(html.match(/data-activity=/g).length, 4)
  assert.match(html, /data-activity="bike"/)
  assert.equal(previousStep('starts', 'bike'), 'activity')
  assert.equal(launches('bike').length, 3)
  assert.match(html, /id="enter"/)
  assert.doesNotMatch(html, /data-mode=/)
  for (const name of ['Nordic ski jumping', 'Mountain biking', 'Ski paragliding']) assert.ok(html.includes(name))
})

test('flight modes explain the objective and only offer playable launches on each map', () => {
  const modes = menu('mode')
  for (const [mode, note] of Object.entries(objectives)) {
    assert.ok(modes.includes('data-mode="' + mode + '"'))
    const maps = menu('maps', mode)
    assert.ok(maps.includes('Objective') && maps.includes(note))
    assert.ok(!modes.includes(note), 'Keep the full objective on the map step only')
    assert.match(maps, mode === 'rings' || mode === 'clock' ? /2 courses/ : /launches/)
    for (const area of areas) {
      const list = launches(mode).filter(l => l.area === area.id)
      assert.ok(list.length && maps.includes('data-area="' + area.id + '"'))
      const html = menu('starts', mode, list[0])
      assert.equal(html.match(/data-start=/g).length, list.length)
      list.forEach((l,i) => {
        assert.ok(html.includes('data-start="' + i + '"') && html.includes(l.name))
        if (['clock', 'rings'].includes(mode)) assert.ok(l.course)
      })
    }
  }
})

test('Back reverses each path, both map views stay in reach and pictures work offline', () => {
  for (const mode of [...Object.keys(objectives), 'foot','board']) {
    let step = 'ready'
    const visited = []
    while (visited.length < 6) {
      visited.push(step)
      const html = menu(step, mode)
      assert.match(html, /id="homeModel"/)
      assert.match(html, /id="homeMap"/)
      for (const [,path] of html.matchAll(/src="\.\/(.*?)"/g)) assert.ok(existsSync('public/' + path), path)
      if (step === 'activity') break
      step = previousStep(step, mode)
    }
    assert.deepEqual(visited, ['ready','starts', ...mode === 'board' ? [] : ['maps'], ...objectives[mode] ? ['mode'] : [],'activity'])
  }
})

test('park deep links keep all six lines and selected gear alongside Start here', () => {
  const html = menu('ready','board',launches('board').find(l => l.name === 'Terrain park'))
  assert.match(html, /data-lane="pipe" aria-pressed="true"/)
  assert.match(html, /data-gear="ski" aria-pressed="true"/)
  assert.equal(html.match(/data-lane=/g).length, lines.length)
  assert.match(html, /id="enter"/)
})

test('the menu distinguishes cliff, balloon and plane exits before spawning', () => {
  const high = launches('free').find(l => l.area === 'high')
  const html = menu('starts', 'free', high)
  for (const label of ['Cliff ·', 'Balloon ·', 'Plane ·']) assert.ok(html.includes(label))
  assert.match(menu('activity'), /4 modes · 4 maps/)
  assert.match(menu('activity'), /5 runs · 6 park lines/)
  assert.match(menu('activity'), /23 starting points/)
})

test('the live timer and split times roll directly from 59.9 to the next minute', () => {
  assert.equal(clock(59.94), '0:59.9')
  assert.equal(clock(59.96), '1:00.0')
  assert.equal(clock(119.99), '2:00.0')
  assert.equal(clock(107.4), '1:47.4')
})
