// Every word in the scenery, on one sheet: numbers for the cabins, names over
// the doors, notices at the lift. The layout is worked out here so that the
// builders can use it without a canvas. `paintSigns` draws it in the browser.
const WIDTH = 2048,
  ROW = 128
const ink = '#f4f1e8',
  night = '#1d2a33',
  red = '#b02a22',
  green = '#2f6b45',
  yellow = '#f0b423',
  timber = '#6b4a30'
// name, words, ground, ink, optional second line
const notices = [
  ['gondola', 'LANGEGGEN GONDOLA', night, ink],
  ['valley', 'VALLEY STATION  31 m', night, ink],
  ['middle', 'MIDDLE STATION  973 m', night, ink],
  ['top', 'TOP STATION  1731 m', night, ink],
  ['in', 'ENTRANCE  \u2192', green, ink],
  ['in2', '\u2190  ENTRANCE', green, ink],
  ['out', 'EXIT  \u2192', red, ink],
  ['out2', '\u2190  EXIT', red, ink],
  ['wait', 'WAIT BEHIND THE LINE', yellow, '#1b1b1b'],
  ['doors', 'DOORS CLOSE BY THEMSELVES', yellow, '#1b1b1b'],
  ['eight', 'MAX 8 PERSONS  640 kg', ink, '#1b1b1b'],
  ['staff', 'STAFF ONLY', red, ink],
  ['volts', 'DANGER  HIGH VOLTAGE', yellow, '#1b1b1b'],
  ['up', 'UP  \u25b2', green, ink],
  ['down', 'DOWN  \u25bc', '#2c5d8f', ink],
]
export const cells = {}
let row = 0,
  used = 0
const plan = []
// Rough width of condensed capitals, in row heights.
const lengthOf = (text) => 0.5 + [...text].reduce((w, c) => w + (c === ' ' ? 0.2 : '\u2191\u2192\u2190\u25b2\u25bc'.includes(c) ? 0.62 : 'MW'.includes(c) ? 0.52 : 'I1'.includes(c) ? 0.24 : 0.39), 0)
function room(wide) {
  if (used + wide * ROW > WIDTH) {
    row++
    used = 0
  }
  const x = used
  used += Math.ceil(wide * ROW)
  return x
}
export let HEIGHT = 1024
export function notice(name, text, ground = timber, color = ink) {
  if (cells[name]) return cells[name]
  const wide = lengthOf(text),
    x = room(wide),
    y = (row + 1) * ROW
  plan.push({ x, y, w: wide * ROW, text, ground, color })
  if (y + ROW > HEIGHT) throw Error('The sign sheet is full')
  // A hair inside the cell, so a neighbour never bleeds in.
  return (cells[name] = { wide, at: [(x + 2) / WIDTH, (y + 2) / HEIGHT, (x + wide * ROW - 2) / WIDTH, (y + ROW - 2) / HEIGHT] })
}
for (const n of notices) notice(...n)
// Digits fill the first row, each 0.55 of a row wide. The shader finds them.
export const DIGIT = { step: 0.55 * ROW, u: (0.55 * ROW) / WIDTH, v: ROW / HEIGHT }

export async function paintSigns() {
  await document.fonts?.load?.('700 100px "Barlow Condensed"').catch(() => {})
  const c = document.createElement('canvas')
  c.width = WIDTH
  c.height = HEIGHT
  const g = c.getContext('2d')
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const face = '"Barlow Condensed", "Arial Narrow", sans-serif'
  g.fillStyle = '#000'
  g.fillRect(0, 0, WIDTH, HEIGHT)
  g.fillStyle = '#fff'
  g.font = '700 ' + ROW * 1.06 + 'px ' + face
  for (let i = 0; i < 10; i++) g.fillText(String(i), (i + 0.5) * DIGIT.step, ROW * 0.55)
  for (const { x, y, w, text, ground, color } of plan) {
    g.fillStyle = ground
    g.fillRect(x, y, w, ROW)
    g.strokeStyle = color
    g.globalAlpha = 0.55
    g.lineWidth = 4
    g.strokeRect(x + 7, y + 7, w - 14, ROW - 14)
    g.globalAlpha = 1
    g.fillStyle = color
    g.font = '700 ' + ROW * 0.68 + 'px ' + face
    g.fillText(text, x + w / 2, y + ROW * 0.545, w - 30)
  }
  return c
}
