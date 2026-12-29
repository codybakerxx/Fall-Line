import test from 'node:test'
import assert from 'node:assert/strict'
import { fresh, Ride } from '../src/board.js'
import { carveInput, carveSpeed, toggleCarve } from '../src/autocarve.js'

const ride = new Ride({ ground: (x, z) => 1000 + .43 * z, powder: () => 0, blocked: () => false })
function rider(gear, speed = 16, switched = false) {
  const yaw = switched ? Math.PI : 0, b = fresh(yaw, gear)
  b.switch = switched
  b.vz = -speed / Math.hypot(1, .43)
  b.vy = .43 * b.vz
  return { x: 0, y: 1000, z: 0, b, yaw }
}

test('double-tap requires 20 mph, a grounded rider and room for free turns', () => {
  assert.equal(toggleCarve(rider('board', carveSpeed - .01)), 'slow')
  assert.equal(toggleCarve(rider('ski', carveSpeed + .01)), 'on')
  for (const key of ['air', 'rail', 'launch', 'revert', 'load']) {
    const r = rider('board')
    r.b[key] = 1
    assert.equal(toggleCarve(r), undefined)
    assert.equal(r.b.autoCarve, null)
  }
  const r = rider('board')
  const pipe = { x: 0, z: 2, rim: 10, to: 440 }
  assert.equal(toggleCarve(r, pipe), 'pipe')
  r.z = -500
  assert.equal(toggleCarve(r, pipe), 'on')
  assert.equal(toggleCarve(r, pipe), 'off')
})

test('linked S turns load both edges without spinning, drifting or leaving the snow', () => {
  for (const gear of ['ski','board']) for (const speed of [9,16,25]) for (const switched of [true,false]) {
    const r = rider(gear, speed, switched), b = r.b
    assert.equal(toggleCarve(r), 'on')
    let swaps = 0, side = 0, left = 0, right = 0
    for (let i=0; i<12*120; i++) {
      assert.equal(ride.step(r, 1/120), '')
      if (Math.abs(b.edge) > .35 && Math.sign(b.edge) !== side) {
        side = Math.sign(b.edge)
        swaps++
      }
      left = Math.min(left,r.x)
      right = Math.max(right,r.x)
      assert.ok(b.autoCarve && !b.revert && !b.air && !b.wind)
      assert.equal(b.switch,switched)
    }
    assert.ok(swaps >= 7 && left < -1 && right > 1 && left > -6 && right < 6)
  }
})

test('both steering directions work during a carve, and Jump releases it without winding up a spin', () => {
  for (const gear of ['ski','board']) for (const side of [-1,1]) {
    const r = rider(gear)
    toggleCarve(r)
    for (let i=0; i<120; i++) ride.step(r, 1/120,{ x: side * .65 })
    assert.ok(side*r.x > 2 && r.b.autoCarve)
    for (let i=0; i<75; i++) ride.step(r,1/120,{jump:true})
    assert.equal(r.b.autoCarve,null)
    for (let i=0; i<70; i++) ride.step(r,1/120)
    assert.ok(r.b.air && Math.abs(r.b.spin)<.1 && !r.b.flip)
  }
})

test('a new push up cancels instantly, even between ticks or after starting in a tuck', () => {
  const r = rider('ski')
  toggleCarve(r,null,1)
  ride.step(r,1/120,{ y:1 })
  assert.ok(r.b.autoCarve)
  carveInput(r.b,0,false)
  carveInput(r.b,.85,false)
  assert.equal(r.b.autoCarve,null)
  toggleCarve(r)
  ride.step(r,1/120,{y:.6})
  assert.equal(r.b.autoCarve,null)
})

// In deep powder at about 60 km/h the rider sets an edge, stays low
// through the arc, then stands up briefly before crossing to the other side.
test('powder turns sustain both edges and traverse the slope at the recorded cadence', () => {
  const slope = .64
  const powder = new Ride({ ground: (x, z) => 1000 + slope * z, powder: () => 1, blocked: () => false })
  for (const hz of [30, 60, 120]) for (const switched of [true, false]) {
    const r = rider('board', 17, switched), { b } = r
    b.vz = -17 / Math.hypot(1, slope)
    b.vy = slope * b.vz
    b.deep = 1
    toggleCarve(r)
    let side = 1, last = 0, changes = 0, loaded = 0, peak = 0, heading = 0
    for (let i = 0; i < 16 * hz; i++) {
      assert.equal(powder.step(r, 1 / hz), '')
      if (side * b.edge < 0) {
        if (changes >= 2) {
          const duration = i / hz - last
          assert.ok(duration > 1.42 && duration < 1.9, 'edge-to-edge time ' + duration)
          assert.ok(loaded > .52, 'hold the edge through the turn')
          assert.ok(peak > .74 && heading > .34, 'lean into a real change of heading')
        }
        changes++
        last = i / hz
        side *= -1
        loaded = peak = heading = 0
      }
      if (Math.abs(b.edge) > .68) loaded += 1 / hz
      peak = Math.max(peak, Math.abs(b.lean))
      heading = Math.max(heading, Math.abs(Math.atan2(b.vx, -b.vz)))
      assert.ok(Math.abs(r.x) < 6 && b.autoCarve && b.switch === switched)
    }
    assert.ok(changes >= 9)
  }
})
