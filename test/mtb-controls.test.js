import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MTB } from '../src/mtb.js'
import { BikeControls } from '../src/mtb-controls.js'
import { JumpStroke } from '../src/snowtouch.js'
import { Trip } from '../src/trip.js'
import { Run } from '../src/run.js'
import { Pad } from '../src/view.js'
import { levels } from '../src/levels.js'
import { activityOf } from '../src/hud-layout.js'

function setup() {
  const world = { height: () => 25 }
  const run = new Run(world)
  run.reset(levels('bike')[0].start)
  const mtb = new MTB({ world })
  assert.ok(run.cycleOn(mtb, 0))
  const pad = new Pad(), stroke = new JumpStroke(), controls = new BikeControls()
  const keys = new Set(), press = (...codes) => Number(codes.some(k => keys.has(k)))
  const sample = (x = 0, y = 0) => controls.sample(mtb, stroke, x, y, press, pad)
  return { run, mtb, controls, keys, press, stroke, sample, pad }
}

test('mount, make ground, brake, walk and remount in place without carrying over snow or flight state', () => {
  const {run, mtb} = setup()
  const initial = run.x
  assert.equal(activityOf(run), 'bike')
  for (let i=0; i<120; i++) run.pedal(1/120, {forward:1})
  assert.ok(run.x > initial + 1 && run.speed > 3)
  assert.equal(run.cycleOff(), false)
  for (let i=0; i<240; i++) run.pedal(1/120, {brake:1})
  assert.ok(Math.abs(mtb.time - 3) < 1e-6, 'race clock still runs after braking to a stop')
  assert.ok(mtb.continuous)
  const {x, y, z} = run
  assert.equal(run.cycleOff(), true)
  assert.equal(run.bike, null)
  assert.equal(run.mode, 'walk')
  assert.ok(run.cycleOn(mtb))
  assert.equal(mtb.route, -1)
  assert.ok(!mtb.continuous, 'remounting keeps points but cannot set a time record')
  assert.deepEqual([run.x, run.y, run.z], [x, y, z])
  assert.equal(run.f, null)
  assert.equal(run.b, null)
  run.bikeCrash('Tree')
  assert.equal(run.mode,'crashed')
  assert.ok(run.f)
  run.standUp({x,y,z})
  assert.equal(run.bike, null)
  assert.equal(run.f, null)
})

test('all eight swipes are single edges independent of brake and jump, including release between ticks', () => {
  const {controls, sample, mtb, stroke} = setup()
  const at = (x,y) => ({clientX: 314 + x * 30, clientY: 448 + y * 30})
  for (const [x,y,name] of [[-1,0,'Barspin'],[1,0,'Tailwhip'],[0,-1,'Superman'],[0,1,'X-up'],[-1,-1,'No-hander'],[1,-1,'Tabletop'],[-1,1,'Can-can'],[1,1,'Tuck']]) {
    controls.start(false,at(0,0),80)
    controls.move(false,at(x,y))
    assert.equal(controls.selected,name)
    controls.end(false,false)
    assert.equal(sample().trick,name)
    assert.equal(sample().trick,'')
  }
  stroke.start(mtb,4,60,130,0)
  stroke.move(4,60,167,20)
  stroke.move(4,59,110,55)
  stroke.end(4)
  assert.equal(sample().preload,1)
  assert.equal(sample().preload,0)
  controls.start(true,at(0,0),70)
  assert.equal(sample().brake,1)
  controls.move(true,at(0,1))
  assert.equal(sample().balance,1)
  assert.equal(sample().brake,0)
  controls.move(true,at(0,-1))
  assert.equal(sample().balance,-1)
  controls.end(true,true)
  assert.equal(sample().balance,0)
  assert.equal(sample().brake,0)
  controls.start(false,at(0,0),74)
  controls.end(false,true)
  assert.equal(sample().trick,'')
})

test('keyboard and gamepad trick chords, cruise override and crash momentum', () => {
  const {keys, controls, press, sample, pad, run, mtb} = setup()
  keys.add('ShiftLeft')
  controls.keyboard(press)
  keys.delete('ShiftLeft')
  controls.keyboard(press)
  assert.equal(sample().trick,'Barspin')
  pad.bumper=true
  pad.ry=-.9
  assert.equal(sample().trick,'Superman')
  assert.equal(sample().trick,'')
  assert.equal(controls.usingStick(pad),true)
  pad.bumper = false
  assert.equal(controls.usingStick(pad),true)
  pad.ry = 0
  assert.equal(controls.usingStick(pad),false)
  keys.add('ArrowRight').add('ShiftLeft')
  controls.keyboard(press)
  keys.delete('ShiftLeft')
  controls.keyboard(press)
  assert.equal(sample().trick,'Tailwhip')
  assert.equal(controls.usingArrows(press),true)
  keys.clear()
  assert.equal(controls.usingArrows(press),false)
  mtb.auto=true
  assert.equal(sample(.2).auto,true)
  assert.equal(sample(1).auto,false)
  assert.equal(sample(0,-1).auto,false)
  mtb.option = {type:'skinny', side:-1}
  assert.equal(sample(1).auto,true)
  assert.equal(sample(-1).auto,false)
  mtb.escape = .8
  assert.equal(sample(1).auto,false)
  mtb.vx=13
  mtb.vz=5
  mtb.vy=-6
  run.bikeCrash('Rail')
  assert.ok(Math.abs(run.f.speed*Math.sin(run.f.yaw)-13)<1e-8)
  assert.equal(run.f.vy,-6)
})

test('an outing keeps both distances across gear changes and ignores air and recovery for ascent', () => {
  const t = new Trip()
  const run = { mode: 'walk', x: 0, y: 10.96, z: 0, speed: 3 }
  const step = (z, y) => {
    const from = [0, run.y, run.z]
    Object.assign(run, { z, y: y + .96 })
    t.step(run, run.mode, from, .1)
  }
  for(let i=1;i<=4;i++) step(.5*i,10+.25*i)
  assert.equal(t.climb,1)
  assert.ok(Math.abs(t.hike - Math.sqrt(5)) < 1e-8)
  run.mode = 'bike'
  run.bike = { bed: 11, air: .1, landTime: 3 }
  step(3,13)
  Object.assign(run.bike, { bed: 9, air: 0, landTime: 0, trickPoints: 350, lastAirtime: .86 })
  step(4,9)
  assert.deepEqual([t.climb,t.down,t.ride,t.jumps,t.points,t.longest], [1,2,2,1,350,.86])
  run.bike.relocated = true
  step(55,30)
  assert.equal(t.ride,2)
  t.clear()
  assert.equal(t.hike + t.ride + t.jumps + t.top + t.climb,0)
})

test('a long walk keeps a bounded elevation profile, including its starting height', () => {
  const t = new Trip()
  const run = { mode: 'walk', x: 0, y: 10.96, z: 0, speed: 3 }
  for (let i = 1; i <= 24000; i++) {
    const from = [0, run.y, run.z]
    run.z = i
    run.y += .05
    t.step(run, 'walk', from, .25)
  }
  assert.ok(t.profile.length <= 192 && t.spacing > 3)
  assert.ok(Math.abs(t.profile[0]-10.05)<1e-6)
  assert.ok(t.profile.at(-1) > 1190)
  assert.ok(t.climb > 1199)
})

test('a fresh jump press in flight braces for landing without loading a second hop', () => {
  const { run, stroke, mtb, sample } = setup()
  run.pedal(1/120,{preload:1})
  for(let i=0;i<72;i++) run.pedal(1/120,sample())
  assert.ok(mtb.air>.5)
  stroke.start(mtb,7)
  assert.equal(sample().absorb,true)
  for(let i=0;i<110;i++) run.pedal(1/120,sample())
  assert.ok(!mtb.air && mtb.jumps===1 && mtb.load===0)
  stroke.end(7)
  const input=sample()
  assert.equal(input.absorb,false)
  assert.equal(input.preload,0)
  run.pedal(1/120,input)
  assert.ok(!mtb.air)
})
