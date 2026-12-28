import { areas, goals, levels, modeOf } from './levels.js'
import { clock, icon, segments } from './menus.js'

const sports = [
  ['flight', 'Wingsuit BASE jumping', 'wings', 'last-cliff'],
  ['board', 'Snowboarding & skiing', 'snowboard', 'the-bowl'],
  ['foot', 'Explore on foot', 'boot', 'blue-fork'],
]
const coming = [
  ['Nordic ski jumping', '<circle cx="18" cy="5" r="1.8"/><path d="m4 16 6-6 6-3-3 5-4 2m-7 6 19-8 1-2"/>'],
  ['Mountain biking', '<circle cx="5" cy="17" r="4"/><circle cx="19" cy="17" r="4"/><circle cx="15" cy="3" r="1.6"/><path d="m12 6 3 4h3m-6-4-5 5 5 2-1 5m4-8 4 7M5 17l3-5"/>'],
  ['Ski paragliding', '<path d="M1 10C3 0 21 0 23 10c-6-3-16-3-22 0Zm0 0 8 5m14-5-8 5m-6 0 3 2 3-2m-3 2v3m-5 2 11-2 1-1"/><circle cx="12" cy="13" r="1.4"/>'],
]
export const objectives = {
  free: 'Pick a launch point, fly your own line and land safely.',
  rings: 'Fly through the rings in order, then aim for the target to score points.',
  clock: 'Beat the clock. Missed rings and off-target landings add time.',
  target: 'Deploy your chute and land as close to the bullseye as you can.',
}
export const launches = mode => levels(mode).filter(l =>
  mode === 'free' ? l.kind === 'cliff' || l.kind === 'sky' : mode !== 'board' || l.kind === 'board')

export function previousStep(step, mode) {
  if (step === 'ready') return 'starts'
  if (step === 'starts' && mode !== 'board') return 'maps'
  if (step === 'maps' && objectives[mode]) return 'mode'
  return 'activity'
}
const next = '<svg class="next" aria-hidden="true"><use href="#backIcon"/></svg>'
const photo = slug => '<img alt="" src="./places/' + slug + '.webp" draggable="false">'
const title = (label, name) => '<div class="stepTitle"><small>' + label + '</small><h1>' + name + '</h1></div>'
const gear = choice => segments('gear', [['board', icon('snowboard') + 'Snowboard'], ['ski', icon('ski') + 'Skis']], choice)
const modeName = id => id === 'free' ? 'Free flight' : modeOf(id).name
const atlas = '<button id="homeMap">' + icon('chartIcon') + 'Map</button><button id="homeModel">' + icon('layers') + 'Diorama</button>'
const library = '<button id="places">' + icon('gridIcon') + 'Places</button>'

// Each screen shows just one decision. Keep the same map tools in reach while
// moving from the region to an individual exit, course or park line.
export function launchMenu({ step, mode, area, shown, height, best, profile, equipment, line, lines }) {
  const region = areas.find(a => a.id === area)
  let body, footer = atlas
  if (step === 'activity') {
    body = '<h1>Choose an activity</h1><div class="sports">' +
      sports.map(([key, name, symbol, image]) =>
        '<button data-activity="' + key + '">' + photo(image) + icon(symbol) + '<b>' + name + '</b>' + next + '</button>').join('') +
      '</div><div class="soon"><small>Coming soon</small><ul>' + coming.map(([name, path]) =>
        '<li><svg aria-hidden="true" viewBox="0 0 24 24">' + path + '</svg>' + name + '</li>').join('') + '</ul></div>'
    footer = '<button id="enter" title="Quick start at ' + shown.name + '">' + icon('play') + '<span>Quick start<b>' + shown.name + '</b></span></button>' + atlas
  } else if (step === 'mode') {
    body = title('Wingsuit BASE jumping', 'Choose a mode') + '<div class="choices">' +
      Object.entries(objectives).map(([key, note]) =>
        '<button data-mode="' + key + '">' + icon(modeOf(key).icon) + '<span><b>' + modeName(key) + '</b>' + note + '</span>' + next + '</button>').join('') + '</div>'
  } else if (step === 'maps') {
    const pictures = ['storegg', 'red-rim', 'north-icefall', 'monarch-peak']
    const list = launches(mode)
    body = title(modeName(mode), 'Choose a map') +
      '<p>' + (objectives[mode] ?? 'Explore the villages, forests and trails at your own pace.') + '</p><div class="regions">' +
      areas.map(({ id, name }, i) => {
        const count = list.filter(l => l.area === id).length
        return count ? '<button data-area="' + id + '">' + photo(pictures[i]) + '<span><b>' + name + '</b>' + count + (count === 1 ? ' start' : ' starts') + '</span>' + next + '</button>' : ''
      }).join('') + '</div>'
  } else if (step === 'starts') {
    const ride = mode === 'board'
    const list = launches(mode).filter(l => l.area === area)
    body = title(ride ? region.name + ' · ' + list.length + ' runs' : modeName(mode) + ' · ' + region.name,
      ride ? 'Choose a run' : mode === 'foot' ? 'Choose a start' : mode === 'clock' || mode === 'rings' ? 'Choose a course' : 'Choose a launch') +
      (ride ? gear(equipment) : '') + '<div class="choices starts">' +
      list.map((l, i) => {
        const fact = l.course ? l.course.gates.length + ' rings' : height(l)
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
    footer = library + atlas
  }
  return '<div class="launchBody">' + body + '</div><nav aria-label="Mountain tools">' + footer + '</nav>'
}
