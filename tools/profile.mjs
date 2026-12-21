// In-process timing of the animated rig and cloth. Excludes drawing and GPU time.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createPilot } from '../src/pilot.js'
import { readFile } from 'node:fs/promises'
GLTFLoader.prototype.loadAsync = async function (url) {
  const b = await readFile('./public/' + url.slice(2))
  return this.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')
}
for (let tier of [0, 2]) {
  const pilot = await createPilot(tier)
  let ages = []
  for (let i = 0; i < 240; i++) {
    let t = performance.now()
    pilot.update({ flight: 1, spread: 1, airspeed: 48, bank: 0.33, time: i / 60 })
    if (i > 60) ages.push(performance.now() - t)
  }
  ages.sort((a, b) => a - b)
  console.log((tier ? 'High' : 'Low') + ' pilot CPU time in ms', { median: ages[89], p95: ages[170] })
}
