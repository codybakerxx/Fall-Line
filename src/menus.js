import { sorts } from './runs.js'
import { areas, goals, kinds, medal } from './levels.js'

// What the menus look like, as markup. main.js fills them in and listens.
export const icon = (name) => '<svg aria-hidden="true"><use href="#' + name + '" /></svg>'
const picture = (name) => '<img src="./places/' + name + '.webp" alt="" loading="lazy" decoding="async" draggable="false" />'

export const chips = (list, chosen, key) => list.map(([id, name, sign]) => '<button data-' + key + '="' + id + '" aria-pressed="' + (id === chosen) + '">' + (sign ? icon(sign) : '') + name + '</button>').join('')

// One tab for every side of the mountain. They keep their places, and those with
// nothing to offer are dim.
export const tabs = (list, chosen) =>
  areas.map((a) => '<button role="tab" data-area="' + a.id + '" aria-selected="' + (a.id === chosen) + '"' + (list.some((l) => l.area === a.id) ? '' : ' disabled') + '>' + a.name + '</button>').join('')

// The way down as it really is: height over distance, from his feet to the
// target. `ground` holds the heights at even steps, the first is where he starts.
export function descent(ground, labels = null) {
  const top = Math.max(...ground),
    low = Math.min(...ground),
    at = (v) => (2 + 27 * ((top - v) / Math.max(1, top - low))).toFixed(1),
    line = ground.map((v, i) => (i ? 'L' : 'M') + ((i / (ground.length - 1)) * 100).toFixed(1) + ' ' + at(v)).join('')
  return (
    '<div class="descent"><svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><path class="under" d="' + line + 'V32H0Z"/><path class="way" vector-effect="non-scaling-stroke" d="' + line + '"/></svg>' +
    (labels ? '<i style="top:' + (at(ground[0]) / 32) * 100 + '%"></i><i class="goal" style="top:' + (at(ground.at(-1)) / 32) * 100 + '%"></i><b>' + labels[0] + '</b><b>' + labels[1] + '</b>' : '') +
    '</div>'
  )
}

// Every place of one side as a picture with its name, its height and one
// button. The first is the main one and gets more room.
export function shelf(list, area, { mode, sort = 'all', best, height, profile }) {
  const card = (l) => {
    const facts = [l.course ? l.course.gates.length + ' rings' : height(l), best(l)].filter(Boolean),
      times = mode === 'clock' && l.course ? '<div class="medals">' + goals(l.course.par).map((t, i) => '<span class="m' + i + '">' + clock(t).replace(/\.0$/, '') + '</span>').join('') + '</div>' : ''
    return (
      '<article class="level' + (l.main ? ' main' : '') + '">' +
      '<div class="shot">' + picture(l.picture) + (l.kind === 'foot' ? '' : descent(profile(l))) + '<em>' + icon(kinds[l.kind].icon) + '</em></div>' +
      '<div class="about"><h3>' + l.name + '</h3><p>' + l.note + '</p>' + times + '<div class="facts">' + facts.map((t) => '<span>' + t + '</span>').join('') + '</div></div>' +
      '<button class="hot" data-level="' + l.i + '" aria-label="Start at ' + l.name + '">Start here</button></article>'
    )
  }
  return list
    .map((l, i) => ({ ...l, i }))
    .filter((l) => l.area === area && (sort === 'all' || l.kind === sort))
    .map(card)
    .join('')
}
// Round once before splitting minutes, avoiding a frame of 0:60.0.
export function clock(t) {
  const tenths = Math.round(t * 10)
  return Math.floor(tenths / 600) + ':' + (tenths % 600 / 10).toFixed(1).padStart(4, '0')
}

export const tiles = (data) => '<div class="tiles">' + data.map(([k, v]) => '<div><strong>' + v + '</strong><small>' + k + '</small></div>').join('') + '</div>'
export const rows = (data) => data.map(([k, v]) => '<div class="row"><span>' + k + '</span><span>' + v + '</span></div>').join('')
// One of a few, side by side.
export const segments = (key, list, now) => '<div class="segments" role="group">' + list.map(([id, name]) => '<button data-' + key + '="' + id + '" aria-pressed="' + (id === now) + '">' + name + '</button>').join('') + '</div>'
// The hours of the day as little skies.
export const hours = (list, now) => '<div class="hours" role="group" aria-label="Time of day">' + list.map(([id, name]) => '<button data-time="' + id + '" class="' + id + '" aria-pressed="' + (id === now) + '"><i></i><span>' + name + '</span></button>').join('') + '</div>'
// What the map finds: the runs, the lifts and the places to start from.
const facts = (r, fmt) => (r.kind === 'lift' ? fmt(r.rise) + ' m up' : fmt(r.drop) + ' m down') + ', ' + (r.length / 1000).toFixed(1) + ' km' + (r.kind === 'lift' ? '' : ', up to ' + Math.round(r.steepest) + '°')
export function found(book, list, words, fmt) {
  const hit = list.map((p, i) => ({ p, i })).filter(({ p }) => !words || (p.name + ' ' + (sorts[p.kind] ?? p.kind)).toLowerCase().includes(words)),
    row = ({ p, i }) =>
      '<button class="found" data-found="' + i + '"><span class="run ' + p.kind + '"><i></i></span><span><b>' + p.name + (p === book.longest ? '<em>Longest</em>' : p === book.steepest ? '<em>Steepest</em>' : '') + '</b><small>' + (p.points ? facts(p, fmt) : p.note) + '</small></span></button>',
    part = (title, test) => {
      const some = hit.filter(({ p }) => test(p))
      return some.length ? '<h4>' + title + '</h4>' + some.map(row).join('') : ''
    }
  return (
    (words ? '' : tiles([['Vertical', fmt(book.vertical) + ' m'], ['Top', fmt(book.top) + ' m'], ['Runs', book.runs.length], ['Lifts', book.lifts.length]])) +
      part('BASE flights', (p) => p.kind === 'flight') + part('Runs', (p) => p.points && p.kind !== 'lift') + part('Lifts', (p) => p.kind === 'lift') + part('Bike trails', (p) => p.kind === 'bike') + part('Places to start', (p) => p.kind === 'place') || '<p class="aside">Nothing here has that name.</p>'
  )
}
export function runCard(r, book, gear, fmt) {
  const lift = r.kind === 'lift'
  return (
    '<div class="runHead"><span class="run ' + r.kind + '"><i></i></span><div><strong>' + r.name + '</strong><small>' + (lift ? 'Lift' : sorts[r.kind]) + (r === book.longest ? ', the longest here' : r === book.steepest ? ', the steepest here' : '') + '</small></div></div>' +
    (lift ? '' : descent(r.points.filter((_, i) => i % Math.ceil(r.points.length / 40) === 0).map((p) => p[1]))) +
    tiles(lift ? [['Up', fmt(r.rise) + ' m'], ['Length', (r.length / 1000).toFixed(1) + ' km'], ['Top', fmt(r.top) + ' m']] : [['Down', fmt(r.drop) + ' m'], ['Length', (r.length / 1000).toFixed(1) + ' km'], ['Steepest', Math.round(r.steepest) + '°']]) +
    (lift ? '' : segments('gear', [['board', 'Snowboard'], ['ski', 'Skis']], gear)) +
    '<div class="ways"><button class="hot" data-go="run">' + (lift ? 'Start at the bottom' : 'Ride from the top') + '</button></div>'
  )
}
// A setting that is on or off.
export const lever = (id, name, on, note = '') => '<button class="lever" id="' + id + '" role="switch" aria-checked="' + !!on + '"><span>' + name + (note ? '<small>' + note + '</small>' : '') + '</span><i></i></button>'

// Where his boots came down on the rings, seen the way he flew in.
export function face(rings, { x, z }, yaw) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw),
    R = rings.at(-1)[0]
  return (
    '<svg class="face" viewBox="' + [-R - 1, -R - 1, 2 * R + 2, 2 * R + 2].join(' ') + '" aria-hidden="true">' +
    rings.map(([r], i) => '<circle r="' + r + '" class="' + (i % 2 ? 'odd' : 'even') + '"/>').reverse().join('') +
    '<circle class="wave" r="2" cx="' + (x * c + z * s).toFixed(2) + '" cy="' + (z * c - x * s).toFixed(2) + '"/>' +
    '<circle class="spot" r="1.7" cx="' + (x * c + z * s).toFixed(2) + '" cy="' + (z * c - x * s).toFixed(2) + '"/></svg>'
  )
}
// The head of the report: a picture, one large number, and what to make of it.
export const headline = ({ art = '', big, unit, note = '', badge = '' }) =>
  '<div class="report">' + art + '<div><div class="big"><strong>' + big + '</strong><span>' + unit + '</span></div>' + (badge ? '<b class="badge ' + badge.toLowerCase().replace(/ /g, '-') + '">' + badge + '</b>' : '') + '<small>' + note + '</small></div></div>'

export const splits = (course, landing) =>
  '<h3>' + (course.timed ? 'Split times' : 'Ring scores') + '<small>' + course.made + ' / ' + course.gates.length + ' rings</small></h3><ol class="splits">' +
  course.gates
    .map((g, k) => {
      const m = course.marks[k]
      return '<li class="' + (m?.hit ? 'hit' : 'missed') + '"><span>' + g.name + '</span><span>' + (course.timed ? (m?.hit ? clock(m.time) : '+5 s') : m?.hit ? m.points : '–') + '</span></li>'
    })
    .join('') +
  '<li class="target ' + (landing?.points ? 'hit' : 'missed') + '">' + icon('flag') + '<span>Landing target</span><span>' + (course.timed ? (landing?.points ? clock(course.time) : landing ? '+10 s' : '–') : landing?.points || '–') + '</span></li>' +
  (!course.timed && course.clean ? '<li class="bonus hit"><span>Clean run</span><span>200</span></li>' : '') +
  '</ol>'
export { medal }
