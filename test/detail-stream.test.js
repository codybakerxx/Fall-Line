import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detailStream } from '../src/detail-stream.js'

const here = { x: 0, y: 2500, z: 0 }
const page = () => Promise.resolve(new Uint8Array(256))
const noop = () => {}
const flush = () => new Promise(resolve => setImmediate(resolve))

test('detail follows the camera, anticipates descent and ignores seeks and quick travel', () => {
  const s = detailStream({ load: page })
  s.begin(here, 0)
  assert.deepEqual(s.ahead, here)
  s.begin({ x: 5, y: 2498, z: 0 }, .1)
  assert.deepEqual(s.ahead, { x: 85, y: 2466, z: 0 })
  s.begin(here, .08)
  assert.deepEqual(s.ahead, here)
  s.begin({ ...here, z: 10000 }, .1)
  assert.equal(s.ahead.z, 10000)
})

test('long rock forecast damps camera shake, caps fast travel and resets on a seek', () => {
  const s = detailStream({ load: page })
  for (let i = 0; i <= 20; i++) s.begin({ ...here, x: i * 7 }, i / 10)
  assert.ok(s.lead.x > 209 && s.lead.x <= 210)
  s.begin({ ...here, x: 141, z: 0.5 }, 2.015)
  assert.ok(s.lead.z > 0 && s.lead.z < 20)
  for (let i = 1; i <= 20; i++) s.begin({ ...here, x: 141 + i * 15 }, 2.015 + i / 10)
  assert.ok(s.lead.x > 319 && s.lead.x <= 320)
  s.begin(here, 4.1)
  assert.deepEqual(s.lead, { x: 0, y: 0, z: 0 })
})

test('nearest first with duplicate requests, one install per frame, then return buffer and eviction', async () => {
  let clock = 0
  const installed = [], evicted = []
  const s = detailStream({ load: page, now: () => clock })
  function frame(entries = []) {
    s.begin(here, clock / 1000)
    for (const [name, priority] of entries)
      s.want(name, priority, () => installed.push(name), () => evicted.push(name))
    s.end()
  }
  const both = [['arch', 33], ['ice', 55], ['ice', 3]]
  frame(both)
  await flush()
  frame(both)
  assert.deepEqual(installed, ['ice'])
  frame(both)
  assert.deepEqual(installed, ['ice', 'arch'])
  clock = 7900
  frame()
  frame([both[0]])
  clock = 8050
  frame()
  assert.deepEqual(evicted, ['ice'])
  clock = 17000
  frame()
  assert.deepEqual(evicted, installed)
  assert.equal(s.report().resident, 0)
})

test('a cancelled job finishing after a second request for the same region cannot install stale meshes', async () => {
  const installs = [], requests = []
  const s = detailStream({ load: (name, signal) => new Promise(resolve => requests.push({ signal, resolve })) })
  const ask = () => s.want('ice', 1, b => installs.push(b[0]), noop)
  s.begin(here, 0); ask(); s.end()
  s.begin(here, 1); s.end()
  assert(requests[0].signal.aborted)
  s.begin(here, 2); ask(); s.end()
  requests[1].resolve(new Uint8Array([2]))
  requests[0].resolve(new Uint8Array([1]))
  const result = await s.settle()
  assert.equal(result.cancelled, 1)
  assert.equal(result.installed, 1)
  assert.deepEqual(installs, [2])
})

test('a missing page retains the fallback and backs off without blocking other requests', async () => {
  let clock = 0, tries = 0, installed = 0
  const s = detailStream({ now: () => clock, load: async n => {
    if (n === 'rock' && !tries++) throw Error('interrupted')
    return page()
  } })
  const visit = async () => {
    s.begin(here, clock / 1000)
    for (const n of ['ice','rock']) s.want(n, 0, () => installed++, noop)
    s.end()
    return s.settle()
  }
  assert.equal((await visit()).failures, 1)
  assert.equal(installed, 1)
  clock = 100
  await visit()
  assert.equal(tries, 1)
  clock = 16000
  await visit()
  assert.equal(installed, 2)
})

test('a stalled worker cannot hold the only decode slot after changing sites', async t => {
  const { gzipSync } = await import('node:zlib')
  const jobs = [], installed = [], cancelled = []
  const previous = globalThis.Worker
  t.after(() => {
    if (previous === undefined) delete globalThis.Worker
    else globalThis.Worker = previous
  })
  globalThis.Worker = class {
    postMessage({ id, url, cancel }) {
      if (cancel !== undefined) cancelled.push(cancel)
      else jobs.push({ id, url, worker: this })
    }
    terminate() { this.stopped = true }
  }
  t.mock.method(globalThis, 'fetch', async name => new Response(gzipSync(name)))
  const s = detailStream({ parallel: 1 })
  function frame(name) {
    s.begin(here, 1)
    s.want(name, 0, bytes => installed.push(new TextDecoder().decode(bytes)), noop)
    s.end()
  }
  frame('arch')
  await flush()
  assert.equal(jobs.length, 1)
  frame('tunnel')
  await flush()
  frame('tunnel')
  await flush()
  assert.equal(jobs.length, 2)
  const { worker, id } = jobs[0]
  assert.deepEqual(cancelled, [id])
  assert.equal(jobs[1].url, './world/tunnel')
  worker.onmessage({ data: { id, data: new Uint8Array(3) } })
  worker.onmessageerror()
  const result = await s.settle()
  assert.equal(worker.stopped, true)
  assert.deepEqual(installed, ['./world/tunnel'])
  assert.equal(result.failures, 0)
  assert.equal(result.cancelled, 1)
})

test('a stationary view wakes for late detail, drains the queue and sleeps after a failure', async () => {
  let dirty = true, draws = 0
  const installed = [], seen = []
  const s = detailStream({ load: async name => {
    if (name === 'missing') throw Error('offline')
    return page()
  }, parallel: 1, now: () => 0, wake: () => { dirty = true } })
  const draw = () => {
    if (!dirty) return
    dirty = false
    draws++
    seen.push(installed.slice())
    s.begin(here, 0)
    for (const [index, name] of ['missing', 'arch', 'mouth', 'hall'].entries())
      s.want(name, index, () => installed.push(name), noop)
    s.end()
  }
  draw()
  draw()
  assert.equal(draws, 1)
  for (let i = 0; i < 12; i++) {
    await flush()
    draw()
  }
  assert.deepEqual(seen.at(-1), ['arch', 'mouth', 'hall'])
  assert.equal(draws, 6)
  assert.equal(s.report().failures, 1)
  assert.equal(dirty, false)
})

test('optional downloads use the document base and the worker returns ready bytes', async t => {
  const jobs = []
  const previous = { Worker: globalThis.Worker, document: globalThis.document }
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
  })
  globalThis.document = { baseURI: 'https://example.org/fall-line/?detail=0' }
  globalThis.Worker = class {
    postMessage(message) { jobs.push(message) }
    terminate() {}
    constructor() { worker = this }
  }
  let worker
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw Error('Unexpected second transfer') })
  const stream = detailStream()
  const installed = []
  stream.begin(here, 0)
  stream.want('rock-abc.bin', 1, bytes => installed.push(bytes), noop)
  stream.end()
  assert.equal(jobs[0].url, 'https://example.org/fall-line/world/rock-abc.bin')
  const bytes = new Uint8Array([1, 2])
  worker.onmessage({ data: { id: jobs[0].id, data: bytes } })
  const result = await stream.settle()
  assert.equal(result.installed, 1)
  assert.equal(installed[0], bytes)
  assert.equal(fetch.mock.callCount(), 0)
  // Retire the worker instead of keeping its idle timer alive in Node.
  worker.onmessageerror()
})
