import { areas, goals, kinds, medal, modes } from './levels.js'

// What the menus look like, as markup. main.js fills them in and listens.
export const icon = (name) => '<svg aria-hidden="true"><use href="#' + name + '" /></svg>'
const picture = (name) => '<img src="./places/' + name + '.webp" alt="" loading="lazy" decoding="async" draggable="false" />'

export const home = () =>
  modes.map((m) => '<button class="mode" data-mode="' + m.id + '">' + picture('mode-' + m.id) + '<span><strong>' + m.name + '</strong><small>' + m.note + '</small></span></button>').join('')

// One tab for every side of the mountain that has something to offer.
export const tabs = (list, chosen) =>
  areas
    .map((a) => {
      const n = list.filter((l) => l.area === a.id).length
      return n
        ? '<button role="tab" data-area="' + a.id + '" aria-selected="' + (a.id === chosen) + '">' + picture('area-' + a.id) + '<span><strong>' + a.name + '</strong><small>' + n + (list[0].course ? (n > 1 ? ' runs' : ' run') : n > 1 ? ' places' : ' place') + '</small></span></button>'
        : ''
    })
    .join('')

// `best` and `height` say what is known about a level, or nothing.
export function shelf(list, area, { mode, best, height }) {
  const mine = list.map((l, i) => ({ ...l, i })).filter((l) => l.area === area),
    { note } = areas.find((a) => a.id === area)
  let kind = ''
  const card = (l) => {
    const tags = [l.course ? l.course.gates.length + ' rings' : kinds[l.kind].tag, height(l), best(l)].filter(Boolean),
      times = mode === 'clock' && l.course ? '<div class="medals">' + goals(l.course.par).map((t, i) => '<span class="m' + i + '">' + clock(t).replace(/\.0$/, '') + '</span>').join('') + '</div>' : ''
    return (
      '<article class="level' + (l.main ? ' main' : '') + '">' +
      '<div class="shot">' + picture(l.picture) + (l.main ? '<em>' + (l.course ? 'Start with this one' : 'Main drop point') + '</em>' : '') + '</div>' +
      '<div class="about"><h3>' + l.name + '</h3><p>' + l.note + '</p>' + times +
      '<div class="tags">' + tags.map((t) => '<span>' + t + '</span>').join('') + '</div></div>' +
      '<button class="hot" data-level="' + l.i + '" aria-label="Start at ' + l.name + '">' + icon('play') + 'Start here</button></article>'
    )
  }
  return (
    '<p class="lead">' + note + '</p>' +
    mine
      .map((l) => {
        const title = mode === 'free' && !l.main && l.kind !== kind ? '<h4>' + kinds[l.kind].name + '</h4>' : ''
        if (!l.main) kind = l.kind
        return title + card(l)
      })
      .join('')
  )
}
export const clock = (t) => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0')

export const tiles = (data) => '<div class="tiles">' + data.map(([k, v]) => '<div><small>' + k + '</small><strong>' + v + '</strong></div>').join('') + '</div>'
export const rows = (data) => data.map(([k, v]) => '<div class="row"><span>' + k + '</span><span>' + v + '</span></div>').join('')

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
  '<ol class="splits">' +
  course.gates
    .map((g, k) => {
      const m = course.marks[k]
      return '<li class="' + (m?.hit ? 'hit' : 'missed') + '"><span>' + g.name + '</span><span>' + (course.timed ? (m?.hit ? clock(m.time) : '+5 s') : m?.hit ? m.points : '–') + '</span></li>'
    })
    .join('') +
  '<li class="' + (landing?.points ? 'hit' : 'missed') + '"><span>Landing target</span><span>' + (course.timed ? (landing?.points ? clock(course.time) : landing ? '+10 s' : '–') : landing?.points || '–') + '</span></li>' +
  (!course.timed && course.clean ? '<li class="hit"><span>Clean run</span><span>200</span></li>' : '') +
  '</ol>'
export { medal }
