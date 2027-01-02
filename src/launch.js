import { LATE } from './checkpoints.js'
import { rings } from './target.js'
import { areas, goals, levels, modeOf, slug } from './levels.js'
import { clock, icon, segments } from './menus.js'

const sports = [
  ['flight', 'Wingsuit BASE jumping', 'wings', 'last-cliff'],
  ['board', 'Snowboarding & skiing', 'snowboard', 'the-bowl'],
  ['bike', 'Mountain biking', 'mtbIcon', 'bike-black-timber'],
  ['foot', 'Explore on foot', 'boot', 'blue-fork'],
]
const coming = [
  ['Nordic ski jumping', '<circle cx="18" cy="5" r="1.8"/><path d="m4 16 6-6 6-3-3 5-4 2m-7 6 19-8 1-2"/>'],
  ['Ski paragliding', '<path d="M1 10C3 0 21 0 23 10c-6-3-16-3-22 0Zm0 0 8 5m14-5-8 5m-6 0 3 2 3-2m-3 2v3m-5 2 11-2 1-1"/><circle cx="12" cy="13" r="1.4"/>'],
]
export const objectives = {
  free: 'Fly any line you like. Open your parachute and land safely. No timer or gates.',
  rings: 'Fly through the rings in order. Aim for the center of each ring and the landing target to earn more points.',
  clock: `Race through the rings. Add ${LATE.ring} seconds per missed ring and ${LATE.target} seconds for missing the target.`,
  target: `Open your parachute and land on the bullseye for ${rings[0][1]} points. The closer you land, the more you score.`,
}
export const launches = mode => levels(mode).filter(l =>
  mode === 'free' ? l.kind === 'cliff' || l.kind === 'sky' : mode !== 'board' || l.kind === 'board')

export function previousStep(step, mode) {
  if (step === 'ready') return 'starts'
  if (step === 'starts' && mode !== 'board' && mode !== 'bike') return 'maps'
  if (step === 'maps' && objectives[mode]) return 'mode'
  return 'activity'
}
const next = '<svg class="next" aria-hidden="true"><use href="#backIcon"/></svg>'
const photo = slug => '<img alt="" decoding="async" loading="lazy" src="./places/' + slug + '.webp" draggable="false">'
const title = (label, name) => '<div class="stepTitle"><small>' + label + '</small><h1>' + name + '</h1></div>'
const gear = choice => segments('gear', [['board', icon('snowboard') + 'Snowboard'], ['ski', icon('ski') + 'Skis']], choice)
const modeName = id => id === 'free' ? 'Free flight' : modeOf(id).name
const guide = {
  free: 'Choose your own route',
  rings: 'Fly through rings for points',
  clock: 'Race for a medal',
  target: 'Test your parachute skills',
}
function launchFact(l, height) {
  if (l.fact) return l.fact
  if (l.course) return l.course.gates.length + ' rings'
  if (l.kind === 'foot' || l.kind === 'board') return height(l)
  const type = l.kind === 'cliff' ? 'Cliff' : l.start.deck ? 'Balloon' : 'Plane'
  return type + ' · ' + height(l)
}
const atlas = '<button id="homeMap">' + icon('chartIcon') + 'Map</button><button id="homeModel">' + icon('layers') + 'Diorama</button>'
const library = '<button id="places">' + icon('gridIcon') + 'Places</button>'

// Each screen shows just one decision. Keep the same map tools in reach while
// moving from the region to an individual exit, course or park line.
export function launchMenu({ step, mode, area, shown, height, best, profile, equipment, line, lines }) {
  const region = areas.find(a => a.id === area)
  let body, shortcut = '', tools = atlas
  if (step === 'activity') {
    const info = {
      flight: Object.keys(objectives).length + ' modes · ' + areas.length + ' maps',
      board: launches('board').length + ' runs · ' + lines.length + ' park lines',
      bike: launches('bike').length + ' trails · Freeride',
      foot: launches('foot').length + ' starting points',
    }
    body = '<h1>Choose an activity</h1><div class="sports">' +
      sports.map(([key, name, symbol, image]) =>
        '<button data-activity="' + key + '">' + photo(image) + '<span><b>' + name + '</b><small>' + icon(symbol) + info[key] + '</small></span>' + next + '</button>').join('') +
      '</div><div class="soon"><small>Coming soon</small><ul>' + coming.map(([name, path]) =>
        '<li><svg aria-hidden="true" viewBox="0 0 24 24">' + path + '</svg>' + name + '</li>').join('') + '</ul></div>'
    shortcut = '<button id="enter" title="Quick start at ' + shown.name + '">' + icon('play') + '<span>Quick start<b>' + shown.name + '</b></span></button>'
  } else if (step === 'mode') {
    body = title('Wingsuit BASE jumping', 'Choose a mode') + '<div class="choices">' +
      Object.keys(objectives).map(key =>
        '<button data-mode="' + key + '">' + icon(modeOf(key).icon) + '<span><b>' + modeName(key) + '</b>' + guide[key] + '</span>' + next + '</button>').join('') + '</div>'
  } else if (step === 'maps') {
    const list = launches(mode)
    const course = mode === 'clock' || mode === 'rings'
    const noun = course ? 'course' : mode === 'foot' ? 'start' : 'launch'
    const objective = objectives[mode] ?? 'Explore the villages, forests and trails at your own pace.'
    body = title(modeName(mode), 'Choose a map') +
      '<div class="objective">' + icon(modeOf(mode).icon) + '<p><strong>' + (mode === 'foot' ? 'On foot' : 'Objective') + '</strong>' + objective + '</p></div>' +
      '<div class="regions">' + areas.map(({ id, name, main }) => {
        const count = list.filter(l => l.area === id).length
        return count ? '<button data-area="' + id + '">' + photo(slug(main)) + '<span><b>' + name + '</b>' + count + ' ' + noun + (count === 1 ? '' : noun === 'launch' ? 'es' : 's') + '</span>' + next + '</button>' : ''
      }).join('') + '</div>'
  } else if (step === 'starts') {
    const ride = mode === 'board'
    const list = launches(mode).filter(l => l.area === area)
    body = title(ride ? region.name + ' · ' + list.length + ' runs' : modeName(mode) + ' · ' + region.name,
      ride ? 'Choose a run' : mode === 'bike' ? 'Choose a trail' : mode === 'foot' ? 'Choose a start' : mode === 'clock' || mode === 'rings' ? 'Choose a course' : 'Choose a launch') +
      (ride ? gear(equipment) : '') + '<div class="choices starts">' +
      list.map((l, i) => {
        const fact = launchFact(l, height)
        return '<button data-start="' + i + '">' + photo(l.picture) + '<span><b>' + l.name + '</b>' +
          [fact, best(l)].filter(Boolean).join(' · ') + '</span>' + next + '</button>'
      }).join('') + '</div>'
  } else {
    const l = shown
    const badge = mode === 'board' ? (equipment === 'ski' ? 'Skiing' : 'Snowboarding') : modeName(mode)
    const times = mode === 'clock' && l.course ? '<div class="medals">' + goals(l.course.par).map((t, i) => '<span class="m' + i + '">' + clock(t).replace(/\.0$/, '') + '</span>').join('') + '</div>' : ''
    body = title(l.name === region.name ? badge : region.name + ' · ' + badge, l.name) +
      '<p>' + (line?.note ?? l.note) + '</p>' +
      (line || l.kind === 'foot' ? '' : profile(l)) + times +
      (l.kind === 'board' ? '<div id="outfit">' + gear(equipment) +
        (line ? segments('lane', lines.map(({ key, label }) => [key, label]), line.key) : '') + '</div>' : '') +
      '<button class="hot" id="enter">' + icon('play') + 'Start here</button>'
    tools = library + atlas
  }
  return '<div class="launchBody">' + body + '</div><nav aria-label="Mountain tools">' + shortcut + '<div class="atlasLinks">' + tools + '</div></nav>'
}
