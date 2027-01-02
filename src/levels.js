import { courses } from './checkpoints.js'
import { fields, frostland, highland, redland, starts } from './world.js'

// What the menus offer: the ways to play, the four sides of the mountain, and
// which places belong to which. Knows nothing about the page.
export const areas = [
  { id: 'fjord', name: 'Fjord side', note: 'Green slopes, forest and the fjord', main: 'Storegg' },
  { id: 'red', name: 'Red Rim', note: 'Canyons, arches and waterfalls', main: 'Red Rim' },
  { id: 'ice', name: 'North Icefall', note: 'Glacier, ice tunnels and the ski resort', main: 'North Icefall' },
  { id: 'high', name: 'Fourteeners', note: 'High peaks, wildflowers and hiking trails', main: 'Monarch Peak' },
]
export const modes = [
  { id: 'free', icon: 'wings', name: 'Free play', note: 'Fly, walk or ride anywhere' },
  { id: 'rings', icon: 'ring', name: 'Checkpoints', note: 'Hit every ring on the way down' },
  { id: 'clock', icon: 'clockIcon', name: 'Time trial', note: 'Race the clock to the target' },
  { id: 'board', icon: 'snowboard', name: 'Ski or board', note: 'Runs, glades, powder, terrain park' },
  { id: 'target', icon: 'bull', name: 'Target landing', note: 'Put it down on the bullseye' },
  { id: 'bike', icon: 'mtbIcon', name: 'Mountain biking', note: 'Downhill trails and freeride' },
  { id: 'foot', icon: 'boot', name: 'On foot', note: 'Villages, canyons, ice halls' },
]
export const modeOf = (id) => modes.find((m) => m.id === id) ?? modes[0]
// Out of a plane it is the land ahead of him that counts, not what is under him.
export const areaOf = ({ x, z, yaw = 0, air = 0 }) => {
  const ahead = air ? 900 : 0,
    p = [x + ahead * Math.sin(yaw), z - ahead * Math.cos(yaw)]
  return highland(...p) > 0.5 ? 'high' : redland(...p) > 0.5 ? 'red' : frostland(...p) > 0.5 ? 'ice' : 'fjord'
}
export const kinds = {
  cliff: { name: 'Cliffs', icon: 'wings' },
  sky: { name: 'From the sky', icon: 'chute' },
  board: { name: 'Ski or board', icon: 'snowboard' },
  bike: { name: 'Bike park', icon: 'mtbIcon' },
  foot: { name: 'On foot', icon: 'boot' },
}
export const kindOf = (s) => (s.board ? 'board' : s.air || s.deck ? 'sky' : s.foot ? 'foot' : 'cliff')
export const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')

// Straight over a landing target, for nothing but the landing.
const over = fields.map((f, i) => ({
  name: ['Over the village', 'Over the red beach', 'Over the snow field', 'Over the meadow'][i],
  route: 'Out of a plane, 900 m above the target',
  x: f.x + [60, -40, 30, -30][i],
  z: f.z + (i === 3 ? -620 : 620),
  yaw: i === 3 ? Math.PI : 0,
  air: 900,
  goal: i,
}))
const named = (name) => starts.find((s) => s.name === name)
const place = (start) => ({ name: start.name, note: start.route.replace(/^(On foot|Ski or board) · /, '').replace(/^./, (c) => c.toUpperCase()).replace(/ · /g, ', '), kind: kindOf(start), start, picture: slug(start.name), area: areaOf(start) })
const course = (def) => ({ name: def.name, note: def.note, kind: 'cliff', course: def, start: starts[def.start], picture: 'run-' + slug(def.name), area: areaOf(starts[def.start]) })

// Route indices match places.trails. Keep the starts independent of the
// numbered exits used by old saved links, records and checkpoint courses.
const descents = [
  ['Ridge Runner', -380, -1260, .84855, '2.3 km · Steep', 'Drop over the ridge and pump the rollers. Let go of Jump at the lip for more air.'],
  ['Fjord Flow', -180, -2725, .88157, '3.0 km · Endurance', 'Follow the longest line to the fjord. Scrub speed before the corners and let the bike run on the straights.'],
  ['Black Timber', -420, -1270, -.84090, '1.9 km · Technical', 'Link timber takeoffs, narrow bridges and dirt landings. Swipe Tricks in the air and line up both wheels before touchdown.'],
].map(([name, x, z, yaw, fact, note], bike) => ({
  name, note, fact, area: 'fjord', kind: 'bike', main: !bike, picture: 'bike-' + slug(name),
  start: { name, x, z, yaw, foot: true, bike, route: note },
}))

// Everything a way to play has to offer, the main place of each side first.
export function levels(mode) {
  if (mode === 'bike') return descents
  const all =
    mode === 'rings' || mode === 'clock'
      ? courses.map(course)
      : mode === 'target'
        ? [...over, ...['Last cliff', 'Last wall', 'Frost step', 'Osprey ledge'].map(named)].map(place)
        : mode === 'board'
          ? [...starts.filter((s) => s.board), named('Ski village')].map(place)
          : starts.filter((s) => mode !== 'foot' || kindOf(s) === 'foot').map(place)
  const order = Object.keys(kinds),
    main = areas.map((a) => a.main)
  const sorted = mode === 'free' || mode === 'foot' ? all.sort((a, b) => main.includes(b.name) - main.includes(a.name) || order.indexOf(a.kind) - order.indexOf(b.kind)) : all
  const seen = new Set()
  // The first of every side is shown large.
  return sorted.map((l) => ({ ...l, main: !seen.has(l.area) && !!seen.add(l.area) }))
}

// How good a time is. `par` is what the autopilot of the tests needs.
export const medals = ['Gold', 'Silver', 'Bronze']
export const goals = (par) => [0.85, 1, 1.25].map((k) => Math.round((par * k) / 5) * 5)
export const medal = (par, time) => {
  const i = goals(par).findIndex((t) => time <= t)
  return i < 0 ? '' : medals[i]
}
