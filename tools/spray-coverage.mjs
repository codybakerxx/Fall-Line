// node tools/spray-coverage.mjs
// Estimate rasterized point squares, counting overlaps before depth tests
// and fragment discards. Compare only the broad mist. Thin grains and tracks
// remain at native resolution in both cases. This is not a GPU time model.
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { Ride, fresh } from '../src/board.js'
import { snowSpray } from '../src/snow-spray.js'
import { SnowFollow } from '../src/snowview.js'
import { spray } from '../src/tracks.js'
import { clamp, mix, rng, smooth } from '../src/world.js'

const width = 390, height = 844, dt = 1 / 120
const ground = (x, z) => 1000 + .35 * z
const fract = x => x - Math.floor(x)
const v = new Vector3()

// Mist branch of the spray vertex shader in tracks.js. The rider emits
// either grains <= .26 or mist >= .45, so the latter has a blend of one.
function coverage(geometry, camera, time, scale) {
  const { at, go } = geometry.attributes
  const w = width * scale, h = height * scale
  const focal = camera.projectionMatrix.elements[5] * h / 2
  let pixels = 0
  for (let i = 0; i < geometry.drawRange.count; i++) {
    const big = go.getW(i), t = time - at.getW(i)
    if (big < .45 || t < 0) continue
    const a = fract(at.getX(i) * .317 + go.getZ(i) * .47)
    const b = fract(at.getZ(i) * .709 + go.getX(i) * .23)
    const life = (.48 + .62 * big) * (.88 + .32 * a)
    if (t > life) continue
    const u = t / life, drag = 2.6 + b * 1.8, travel = (1 - Math.exp(-drag * t)) / drag
    const curl = Math.sin(b * 6.283 + u * 5)
    v.set(at.getX(i) + go.getX(i) * travel + (.46 + .38 * curl) * t * t,
      at.getY(i) + go.getY(i) * travel - 3.8 * (t - travel) / drag + .24 * curl * t * t,
      at.getZ(i) + go.getZ(i) * travel + (.16 + .32 * Math.cos(a * 6.283 + u * 4)) * t * t)
    v.applyMatrix4(camera.matrixWorldInverse)
    if (-v.z < camera.near || -v.z > camera.far) continue
    const d = Math.max(.25, -v.z)
    const px = big * (.36 + 1.43 * Math.sqrt(u)) * (.86 + .38 * b) * focal / d
    const see = smooth(0, .04, u) * (1 - u) ** 1.32 * Math.min(1, px) * smooth(.8, 2.35, d)
      * mix(1, smooth(.08, .60, px), smooth(26, 70, d))
    if (see < .005) continue
    const x = w / 2 + v.x * focal / -v.z, y = h / 2 + v.y * focal / -v.z
    if (x < 0 || x > w || y < 0 || y > h) continue
    const r = clamp(px, 1, h * .105) / 2
    pixels += (Math.min(w, x + r) - Math.max(0, x - r)) * (Math.min(h, y + r) - Math.max(0, y - r))
  }
  return pixels / (width * height)
}

function turns(depth, steer) {
  const ride = new Ride({ ground, powder: () => depth, blocked: () => false })
  const b = fresh(), sole = { b, x: 0, z: 0, y: ground(0, 0), yaw: 0 }
  b.vz = -16
  b.vy = .35 * b.vz
  const dust = spray(900), emit = snowSpray(dust, ground, true, rng(714))
  const follow = new SnowFollow(), camera = new PerspectiveCamera(65, width / height, .1, 42000)
  const narrow = clamp(1.26 - camera.aspect), pivot = new Vector3()
  const direct = [], layer = []
  // Low, one snowboarder on an open 35% grade. Alternate steering every
  // second. Allow two seconds to settle, then measure four turns at 60 Hz.
  for (let tick = 1; tick <= 720; tick++) {
    const time = tick * dt
    assert.equal(ride.step(sole, dt, { x: Math.floor((tick - 1) / 120) % 2 ? steer : -steer }), '')
    emit.step({ b, sole }, time, dt)
    if (tick % 2) continue
    dust.update(time)
    // Default snow chase in main.js, without zoom, orbit or jumps.
    follow.update(b, sole.y + .96, dt * 2)
    const lead = follow.lead * (.5 + .16 * narrow), reach = 4.6 + .46 * follow.speed + 1.02 * narrow
    const pitch = -.195 + .84 * follow.pitch + .22 * Math.min(0, follow.pitch + .48)
    pivot.set(sole.x, follow.y - .085 * follow.dip, sole.z)
    follow.chase(camera, pivot, b.way - lead * .23, pitch, reach, ground, null, dt * 2)
    camera.rotateY(-Math.atan2(lead, reach)).rotateX(.085 + .012 * narrow).rotateZ(-follow.bank * .026)
    camera.near = clamp(Math.min(camera.position.distanceTo(pivot) * .22,
      (camera.position.y - ground(camera.position.x, camera.position.z)) * .4), .1, 1.4)
    camera.fov = 56 + 13 * narrow + 6 * follow.speed
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if (tick <= 240) continue
    direct.push(coverage(dust.mesh.geometry, camera, time, 1))
    layer.push(coverage(dust.mesh.geometry, camera, time, .5) + 1)
  }
  const mean = values => values.reduce((sum, x) => sum + x, 0) / values.length
  const p95 = values => values.sort((a, b) => a - b)[Math.ceil(.95 * values.length) - 1]
  assert.ok(mean(direct) > 0 && Number.isFinite(mean(layer)))
  return { frames: direct.length, native: mean(direct).toFixed(3), halfPlusComposite: mean(layer).toFixed(3),
    nativeP95: p95(direct).toFixed(3), halfPlusCompositeP95: p95(layer).toFixed(3) }
}

console.log('Low 390 × 844, mist pixel work in full screens per frame, before depth and discard.')
console.log('Half width and height plus one full-screen composite. No timing or shader cost weighting.')
console.table({ groomed: turns(0, .55), mixed: turns(.5, .55), powder: turns(1, .55), hardPowderTurns: turns(1, 1) })
