// Diagnostic for adjacent 1/60 s Raven Glades frames from perf-route.
// Match whole blocks rather than choosing a convenient colour per pixel.
// Real motion, lighting and parallax also contribute. Compare the same
// camera, graphics tier, output resolution and capture interval only.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import sharp from 'sharp'

async function read(path) {
  const { data, info: { width, height } } = await sharp(path).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const values = new Uint8Array(width * height)
  for (let i = 0; i < values.length; i++) {
    const p = 3 * i
    values[i] = Math.round(.299 * data[p] + .587 * data[p + 1] + .114 * data[p + 2])
  }
  return { values, width, height }
}

function compare(a, b) {
  const { width: w, height: h } = a
  assert(w === b.width && h === b.height)
  assert((w === 390 && h === 844) || (w === 860 && h === 1450), 'Expected phone or portrait2x')
  const [left, top, right, bottom] = w === 390 ? [192, 272, 320, 368] : [400, 384, 656, 576]
  let total = 0, bright = 0
  for (let y = top; y < bottom; y += 16) for (let x = left; x < right; x += 16) {
    let best = Infinity, changes = 0
    for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
      const shift = w * dy + dx
      let sum = 0, count = 0
      for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
        const index = w * (y + j) + x + i
        const d = Math.abs(a.values[index] - b.values[index + shift])
        sum += d
        if (d > 80) count++
      }
      if (sum < best) {
        best = sum
        changes = count
      }
    }
    total += best
    bright += changes
  }
  const n = (bottom - top) * (right - left)
  return { mean: +(total / n).toFixed(2), 'over 80 (%)': +(bright * 100 / n).toFixed(2) }
}

const results = []
for (const dir of process.argv.length > 2 ? process.argv.slice(2) : ['shots/performance']) {
  const frames = JSON.parse(await readFile(join(dir, 'shots.json'), 'utf8'))
  const pair = ['glades', 'glades next'].map(label => frames.find(s => s.label === label))
  assert(pair.every(s => s?.state.site === 'Raven Glades'), 'Expected the perf-route glades pair')
  assert(Math.abs(pair[1].state.clock - pair[0].state.clock - 1 / 60) < .0001)
  const [a, b] = await Promise.all(pair.map(s => read(join(dir, s.file))))
  results.push({ dir, width: a.width, ...compare(a, b) })
}
console.table(results)
