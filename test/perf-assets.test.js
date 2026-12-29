import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { decodeQueue } from '../src/assets.js'
import { groomRuns, unpackGroom } from '../src/groom.js'
import { CELLS, ROWS, gunzip } from '../src/world.js'
import { bakeGroom } from '../tools/bake-groom.mjs'

test('the phone can unpack a small image beside a northern sheet, never a second northern sheet', async () => {
  const schedule = decodeQueue(24)
  let release
  const gate = new Promise(resolve => { release = resolve })
  const starts = []
  const cover = schedule(16, async () => {
    starts.push('cover')
    await gate
    throw Error('decode failed')
  })
  const light = schedule(16, () => starts.push('light'))
  const trees = schedule(6, () => starts.push('trees'))
  await trees
  assert.deepEqual(starts, ['cover', 'trees'])
  release()
  await assert.rejects(cover, /decode failed/)
  await light
  assert.deepEqual(starts, ['cover', 'trees', 'light'])
})

test('baked grooming matches live grading on every path channel and leaves the shared resort layout alone', async () => {
  const places = JSON.parse(await readFile(new URL('../public/world/places.json', import.meta.url), 'utf8'))
  const before = JSON.stringify(places)
  const ways = new Uint8Array(CELLS * ROWS * 4).fill(255)
  const reference = ways.slice()
  const expected = groomRuns(places, reference)
  const planes = await gunzip(bakeGroom(places))
  const result = unpackGroom(places, ways, planes)
  assert.equal(Buffer.compare(ways, reference), 0)
  assert.deepEqual(result, expected)
  assert.equal(result.margin.buffer.byteLength, result.margin.length)
  assert.equal(JSON.stringify(places), before)
})
