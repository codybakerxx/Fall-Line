import { resolveObjectURL } from 'node:buffer'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { staging, warmWinter, clearWinter, winterFile, riderPath } from '../src/advance.js'
import { sceneryReader } from '../src/assets.js'
import { releasePrint, thrift } from '../src/thrift.js'

test('a staged download stays compressed until requested and can be taken only once', async () => {
  let fetched = 0, expanded = 0
  const jobs = staging(async (url, options) => {
    assert.equal(options.priority, 'low')
    fetched++
    return { ok: true, blob: async () => ({ arrayBuffer: () => ++expanded }) }
  })
  jobs.start('tree')
  jobs.start('tree')
  const ready = await jobs.take('tree')
  assert.equal(fetched, 1)
  assert.equal(expanded, 0)
  assert.equal(jobs.take('tree'), undefined)
  assert.equal(ready.arrayBuffer(), 1)
})

test('a failed speculative transfer retries through the mandatory survey reader and save-data stays serial', async t => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url)
    if (options.priority === 'low' && url.includes('stone.bin')) throw Error('offline')
    return new Response(new Uint8Array([23]))
  })
  const take = sceneryReader()
  assert.equal(calls.length, 7)
  for (const name of ['trees.bin', 'stone.bin']) assert.equal(new Uint8Array(await take(name))[0], 23)
  assert.equal(calls.length, 8)
  const direct = sceneryReader({saveData: true})
  assert.equal(calls.length, 8)
  await direct('trees.bin')
  assert.equal(calls.length, 9)
})

test('snow staging follows the requested tier and revokes object URLs even if decoding fails', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async url => {
    requests.push(url)
    return new Response('payload')
  })
  try {
    warmWinter(0)
    warmWinter(0)
    assert.deepEqual(requests, ['./rider.glb', './pilot/snow-low.webp', './pilot/snow-n-low.webp', './pilot/snow-s-low.webp'])
    let objectURL
    await assert.rejects(winterFile(riderPath(0), async url => {
      objectURL = url
      throw Error('decode')
    }), /decode/)
    assert.match(objectURL, /^blob:/)
    assert.equal(resolveObjectURL(objectURL), undefined)
    assert.equal(await winterFile(riderPath(1), url => url), './rider-hi.glb')
    clearWinter()
    assert.equal(await winterFile(requests[1], url => url), requests[1])
  } finally { clearWinter() }
})

test('the phone retires the picture only after the first upload and higher tiers keep recovery data', () => {
  const initial = thrift.on
  try {
    let released = 0
    const source = { tagName:'IMG', width:1024, height:512, removeAttribute: () => released++ }
    thrift.on = true
    const map = releasePrint(new T.Texture(source))
    assert.equal(map.image, source)
    assert.equal(released, 0)
    map.onUpdate(map)
    assert.equal(map.image.width, 1024)
    assert.equal(map.image.height, 512)
    assert.equal(map.onUpdate, null)
    assert.equal(released, 1)
    thrift.on = false
    const kept = releasePrint(new T.Texture(source))
    assert.equal(kept.onUpdate, null)
    assert.equal(kept.image, source)
  } finally { thrift.on = initial }
})

test('changing activity aborts unused requests and keeps a claimed download alive', async () => {
  const signals = new Map()
  const jobs = staging(async (path, options) => {
    signals.set(path, options.signal)
    return new Response('snow')
  })
  jobs.start('needed')
  jobs.start('unused')
  const claimed = jobs.take('needed')
  jobs.clear()
  assert.equal(signals.get('unused').aborted, true)
  assert.equal(signals.get('needed').aborted, false)
  assert.equal(await (await claimed).text(), 'snow')
  assert.equal(jobs.take('unused'), undefined)
})

test('interrupted openings release the seven unclaimed scenery requests', t => {
  const stop = new AbortController(), signals = []
  t.mock.method(globalThis, 'fetch', async (_, { signal }) => {
    signals.push(signal)
    return new Response('x')
  })
  sceneryReader(null, stop.signal)
  stop.abort()
  assert.equal(signals.length, 7)
  assert.ok(signals.every(signal => signal.aborted))
})
