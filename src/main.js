import './chart.css'
import { createRoost } from './mtb-roost.js'
import { MTB } from './mtb.js'
import { createBikeRig } from './mtb-rig.js'
import { Trip } from './trip.js'
import { BikeControls, bikeHelp, swipes } from './mtb-controls.js'
import { adaptive } from './adaptive.js'
import { detailStream } from './detail-stream.js'
import { frameStats, gpuClock, timingPanel, playLog, timingText } from './performance.js'
import { reportLoad, milestone, earlyChoice } from './startup.js'
import './launch.css'
import './rear.css'
import './mtb-hud.css'
import { createHudLayout, activityOf } from './hud-layout.js'
import { HudReadings } from './hud-readings.js'
import { lowOnly, saved, supported } from './download.js'
import { launchMenu, launches, previousStep } from './launch.js'
import { keepScale } from './scale.js'
import { carveSpeed, toggleCarve, carveInput } from './autocarve.js'
import { TiltDrag } from './tilt-pad.js'
import { StickCircle } from './revert.js'
import { JumpStroke, GrabSwipe, bufferTurn, readTurn, snowStick } from './snowtouch.js'
import { SnowFollow, GrabControl } from './snowview.js'
import { Orbit, RearView, Pad, chase, canopyFocus } from './view.js'
import { optics } from './finish.js'
import { cascades, shade } from './cascades.js'
import { snaggedWing } from './canopy.js'
import { addLitter } from './litter.js'
import { soilProbe } from './soil.js'
import { createDebris } from './debris.js'
import { FlightTape } from './replay.js'
import { playback } from './player.js'
import { pilotShadow } from './shadow.js'
import * as T from 'three'
import { addAlpine } from './alpine.js'
import { addBackcountry } from './backcountry.js'
import { addValley } from './valley.js'
import { addRailway } from './railway.js'
import { addAloft, planAloft } from './aloft.js'
import { addDesert } from './desert.js'
import { lakesOf, thinAir, waterLevels } from './highland.js'
import { CornerMap } from './corner.js'
import { colours, rampCSS, runBook, steepColour } from './runs.js'
import { describe, downhill, fromAbove, onFoot, recoverySpot, standing } from './spots.js'
import { openWorld, starts, fields, goalOf, highland, redland, frostland, clamp, mix, smooth, DEEP, SPAN, X0, Z0 } from './world.js'
import { warmWinter, clearWinter } from './advance.js'
import { read, loadMaps, sceneryReader } from './assets.js'
import { handOver, thrift } from './thrift.js'
import { uniforms as air, glsl as airGLSL, driftMap, airOnMaterials, sun } from './air.js'
import { addSky } from './sky.js'
import { Daylight, sunlit, times } from './daylight.js'
import { planMasts } from './piste.js'
import { addGround, surveyMaps } from './ground.js'
import { addWater } from './water.js'
import { createWake } from './wake.js'
import { addMirror, MIRRORED } from './mirror.js'
import { addForest } from './forest.js'
import { addCrags } from './crags.js'
import { addWalls } from './walls.js'
import { addIce } from './ice.js'
import { addSlopes } from './slopes.js'
import { addResort } from './resort.js'
import { LiftContact } from './lift-contact.js'
import { createSplash } from './splash.js'
import { addStream, waterside } from './stream.js'
import { addRivers } from './river.js'
import { addTurf } from './turf.js'
import { createPilot } from './pilot.js'
import { rings } from './target.js'
import { Course, LATE, courses, gateLights, hang } from './checkpoints.js'
import { areaOf, kinds, levels, medal, modeOf } from './levels.js'
import { chips, clock, descent, face, found, headline, hours, icon, lever, runCard, rows, segments, shelf, splits, tabs, tiles } from './menus.js'
import { festivities } from './cheer.js'
import { loadOutfit, snowsuit, tailor } from './outfit.js'
import { MAX_BANK, TILT, bodyPitch, bodyRoll, stuntReady, turnsSoFar } from './flight.js'
import { Run } from './run.js'
import { Sound, channels } from './audio.js'
import { footing as groundMaterial } from './footing.js'
import { gunzip } from './world.js'
import { planPark, lines as parkLines } from './park.js'
import { Ride, snowOf, grabAt, railSweep, stepCombo } from './board.js'
import { unpack } from './riders.js'
import { addKit, poise } from './kit.js'

const $ = (id) => document.getElementById(id)
const stage = $('stage'),
  canvas = $('view'),
  knob = $('stick').querySelector('i')
const touch = navigator.maxTouchPoints > 0 || matchMedia('(pointer:coarse)').matches
const look = new Orbit(),
  rear = new RearView(),
  padState = new Pad()
let rearPointer = null, rearKey = null, rearHintUntil = 0
const profiles = [
  ['Low', 'Smaller textures, simpler trees, no live shadows'],
  ['Medium', 'Full forest, grass and near shadows'],
  ['High', 'Sharp ground and rock, longer shadows'],
  ['Ultra', 'Finest terrain, grass and shadows'],
]
const preference = (key, fallback) => {
  try {
    return localStorage.getItem('fall-line.' + key) ?? fallback
  } catch {
    return fallback
  }
}
const save = (key, value) => {
  try {
    localStorage.setItem('fall-line.' + key, String(value))
  } catch {}
}
const presetURL = new URL(location.href)
const requested = Number(
  presetURL.searchParams.get('detail') ??
    preference('tier', touch ? 0 : (navigator.hardwareConcurrency || 6) < 5 ? 1 : 2),
)
// If the last visit was shut down while it was loading, take the lightest one
// and stay with it until somebody chooses another.
const broke = preference('opening', '') !== ''
if (broke) save('tier', 0)
// Consume the recovery flag once. Keep the chosen tier, start, and line
// in the original link so a later online visit can use full detail again.
const retryLow = presetURL.searchParams.get('savedLow') === '1'
if (retryLow) {
  presetURL.searchParams.delete('savedLow')
  history.replaceState(history.state, '', presetURL.href)
}
const tier = broke || retryLow || lowOnly() ? 0 : Number.isInteger(requested) && profiles[requested] ? requested : 1
thrift.on = tier < 2
save('opening', tier)
const opened = () => {
  try {
    localStorage.removeItem('fall-line.opening')
  } catch {}
}
addEventListener('pagehide', opened)
let lens,
  mirror,
  forest,
  shadows,
  statsVisible = preference('perf', '0') === '1'
// Load optional tools separately. Keep the current screen active while the
// chunk arrives and ignore stale taps after a change of mode.
let Diorama, MountainMap, LEAN, mapLoading, editorLoading, editHud
const hudLayout = createHudLayout(stage, touch, (...args) => editHud(...args))
function loadEditor() {
  return editorLoading ??= import('./hud-editor.js').then(m => { editHud = m.editHud })
    .catch(e => { editorLoading = null; throw e })
}
function loadAtlas() {
  return mapLoading ??= Promise.all([import('./map.js'), import('./diorama.js')])
    .then(([map, model]) => {
      MountainMap = map.MountainMap
      LEAN = map.LEAN
      Diorama = model.Diorama
    }).catch(e => { mapLoading = null; throw e })
}
function toolsUnavailable(e) {
  console.warn('Optional tool unavailable', e)
  if (mode === 'play' || mode === 'replay') return
  const label = mode === 'home' ? $('launch') : $('details')
  if (label && !label.querySelector('[data-unavailable]')) {
    const note = document.createElement('p')
    note.dataset.unavailable = ''
    note.setAttribute('role', 'alert')
    note.textContent = 'Could not load this tool. Check your connection and try again.'
    label.prepend(note)
  }
}
stage.classList.toggle('tiltOnLeft', preference('tiltSide', 'right') === 'left')
const stats = frameStats(), session = playLog(), pacing = adaptive()
function refreshModel() {
  if (mode === 'map') model?.refresh()
}
const stream = detailStream({ wake: refreshModel, low: tier === 0, parallel: navigator.connection?.saveData ? 1 : 2 })
let saver = preference('battery', '0') === '1', economy = saver
let presented = 0, nextPaint = 0, accumulated = 0, cpuWork = 0
function resetPacing() {
  presented = nextPaint = accumulated = cpuWork = gpuMs = 0
  economy = saver
  const restore = pacing.reset()
  if (restore !== undefined) setQuality(restore)
}
let gpu = null, gpuMs = 0, submission = 0
const counter = $('counter')
counter.hidden = !statsVisible
function togglePerf() {
  statsVisible = !statsVisible
  counter.hidden = !statsVisible
  save('perf', +statsVisible)
}
const sound = new Sound()
sound.onStateChange = syncSound
sound.onPreviewChange = id => {
  document.querySelector('#mixChannels .previewing')?.classList.remove('previewing')
  if (id) $('level-' + id)?.parentElement.classList.add('previewing')
}
// Browsers may withhold audio until a gesture. Accept touch release on
// Safari as well as pointer and keyboard input. The speaker handles its
// own first tap, so unlocking cannot turn it straight back off.
function unlockSound(event) {
  if (sound.ctx?.state === 'running' || !sound.enabled || !sound.volume) return
  if (event.code === 'KeyU' || event.target.closest?.('#mute, #sound')) return
  if (mode !== 'loading') sound.start()
}
for (const name of ['pointerdown', 'pointerup', 'touchend', 'keydown'])
  addEventListener(name, unlockSound, { capture: true, passive: true })
function silenceGame() {
  sound.stopPreview()
  sound.update(0, 0, false, 0)
  sound.rest()
}
function titleAudio() {
  return mode === 'home' || (overlayOrigin === 'home' && (mode === 'settings' || mode === 'select'))
}
addEventListener('pagehide', silenceGame)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) silenceGame()
  else if (sound.ctx) sound.start()
})
const tape = new FlightTape()
let replayFrom,
  shadow,
  debris,
  lost = false
const player = playback(tape, sound, closeReplay, surroundings)
// Under the ice there are two grounds, one over the other. It is the one he is on
// that counts, in a replay as well.
const floor = (x, z, y = mode === 'replay' ? pilot.root.position.y : run.y) => run.floor(x, z, y)
// Everything placed on the mountain answers the same questions.
const sights = []
const blocked = (x, y, z) => sights.some((s) => s.collide?.(x, y, z))
const rockContact = (x, y, z) => sights.some((s) => s.solid?.(x, y, z))
// On foot the camera also stays out of houses, porches and lift stations.
const walls = (x, y, z) => rockContact(x, y, z) || !!resort?.collide(x, y, z, true)
// Down in the ice the camera stays in the same hollow as whoever it looks at.
// `burrow` is set from him before every picture: 0 in the open, and under the
// ice how far the corners of the picture stay off it. Right beside a wall that
// is no more than he has himself.
let burrow = 0
const digIn = ({ x, y, z }) => {
  burrow = world.within(x, y, z) ? ([0.45, 0.3, 0.18, 0.08].find((r) => !world.cramped(x, y, z, r)) ?? 0.03) : 0
}
const contact = (x, y, z) => rockContact(x, y, z) || (burrow > 0 && world.cramped(x, y, z, burrow))
const enclosed = (x, y, z) => walls(x, y, z) || (burrow > 0 && world.cramped(x, y, z, burrow))
let boom = 0,
  // In somebody's house: 0 outside, 1 when he is well in.
  indoors = 0,
  tight = false
const aboveLedges = (x, y, z) =>
  Math.max(
    0,
    y - 0.96 - sights.reduce((top, s) => Math.max(top, s.floor?.(x, y, z) ?? -1), floor(x, z)),
  )
const numberFormat = new Intl.NumberFormat('en-US')
const fmt = n => numberFormat.format(Math.round(n))
const lastNumber = new WeakMap()
function hudNumber(el, value) {
  const n = Math.round(value)
  if (lastNumber.get(el) === n) return
  lastNumber.set(el, n)
  setText(el, numberFormat.format(n))
}
const next = () => new Promise((done) => requestAnimationFrame(done))
const keys = new Set()
let atlas,
  resort,
  ice,
  arches = 0,
  // The checkpoint run he is on, if any, and the lights that show it.
  course = null,
  lights = null
let hearWater
let footWake, liftContact, snag
// Direction follows the camera's right vector, even when looking back.
// Sample at the rider's ears, never at the chase camera behind a wall.
function earYaw() {
  const m = camera.matrixWorld.elements
  return Math.atan2(m[2], m[0])
}
let ambient = null
function surroundings({ x, y, z }) {
  if (!sound.ctx || !sound.enabled || !sound.volume) return {}
  const yaw = earYaw(), buried = ice.shade(x, y, z)
  const house = indoors > 0.01 ? resort.homes.hearthAt(x, y, z, yaw) : null
  // Footstep changes at the waterline and pans on a sharp turn are
  // immediate. Distant, slowly moving beds can reuse their last sample.
  const now = performance.now()
  if (!ambient || now - ambient.at > 70 || Math.abs(yaw - ambient.yaw) > .06 ||
      Math.max(Math.abs(x - ambient.x), Math.abs(y - ambient.y), Math.abs(z - ambient.z)) > 2 ||
      ambient.brook > .12 || ambient.roar > .2 || ambient.wet || run.onFoot) {
    ambient = { x, y, z, yaw, at: now, ...hearWater(x, y, z, yaw), ...forest.habitat(x, y, z, yaw),
      train: z > 2600 ? rail.near(x, y, z, yaw) : null }
  }
  return {
    ...ambient, ...house,
    burner: z > 2600 ? aloft.burner(x, y, z) : Infinity,
    night: daylight.now.night,
    indoors: Math.max(indoors, 0.35 * buried),
    ice: buried,
  }
}
// The ski resort: its lifts and people, the terrain park, his board.
let slopes, park, kit, machine, bikeRig, roost
const bikeControls = new BikeControls(), trip = new Trip()
let descentAngle = 0, bikeAside = 0
function mountBike(route = -1) {
  machine ??= new MTB({ world, trails: resort.places.trails, trail: resort.trail, level: run.deck, snow: park.over,
    blocked: run.blocked, surface: (x, z) => groundMaterial({ x, z, y: machine.bed + .96, world }, resort) })
  if (!run.cycleOn(machine, route)) return
  resort.cycling.lane(true)
  bikeRig ??= createBikeRig(scene, resort.skins, world)
  roost ??= createRoost(scene)
  roost.clear()
  behind = 0
  machine.prevY = run.y
  descentAngle = machine.grade
  bikeAside = 0
  eyeLevel = run.y
  currentHelp = ''
}
function bikeSwitch() {
  if (mode !== 'play' || impact || course) return
  if (run.mode === 'board') {
    if (run.speed > 2.5 || run.b.air || run.b.rail) return banner('Brake first', 'Stop before changing gear')
    strap()
  }
  if (run.mode === 'walk' && !run.leap) {
    if (run.immersion() > .22 || indoors > .5) return banner('Find open ground', 'Mount outside on dry land')
    clear()
    mountBike()
    tape.reset()
  } else if (run.mode === 'bike') {
    if (!run.cycleOff()) return banner('Brake to walk', 'Stop on the ground first')
    bikeRig.reset()
    resort.cycling.lane(false)
    walkOn()
  }
}
function autoRide() {
  const b = run.bike
  if (mode !== 'play' || !b || impact) return
  if (!b.auto && !b.canAuto) return banner('Face downhill', 'Start near a marked trail')
  b.auto = !b.auto
  sound.pulse(.12, .15, b.auto ? 660 : 440)
}
function rideTrail(dt, turn, forward) {
  const b = run.bike, finish = b.finished
  b.safe = run.ride.safe
  run.pedal(dt, bikeControls.sample(b, jumpStroke, turn, forward, press, padState))
  if (!b.relocated) roost.step(b, dt, elapsed - acc + dt)
  if (b.landTime === 0) kick = b.landing === 'Sketchy' ? .6 : .18
  if (!finish && b.finished && b.route >= 0 && !b.crash) {
    const name = levels('bike')[b.route].name
    const best = b.continuous && !b.usedAuto && fastest('mtb.' + name, b.time)
    if (b.continuous) record('style.' + name, b.score)
    banner(name + ' · ' + clock(b.time), (best?.fresh ? 'Personal best · ' : '') + b.jumps + ' jumps · ' + fmt(b.score) + ' points')
  }
}
const lineFor = key => parkLines.find(l => l.key === key) ?? parkLines[0]
let parkLine = lineFor(presetURL.searchParams.get('line'))
const inPark = start => start?.name === 'Terrain park'
function selectLine(key) {
  parkLine = lineFor(key)
  if (key !== 'rails') presetURL.searchParams.set('line', parkLine.key)
  else presetURL.searchParams.delete('line')
}
let run, renderer, camera, scene, pilot, world, ground, dome, sunlight, skylight, hearth, probe
let impact = null,
  Impact = null,
  thudAt = 0,
  // Seconds until the results open by themselves after a crash. Moving the
  // camera stops the clock: then they wait for the button.
  settled = 0
const impactEye = new T.Vector3()
// Under the ice: turned and tilted this much to find room for the camera.
let roomy = [0, 1]
const startEye = new T.Vector3(), snagPoint = new T.Vector3()
let mist
const handControl = new GrabControl(), snowFollow = new SnowFollow(),
  jumpStroke = new JumpStroke(), grabSwipe = new GrabSwipe(), grindSwipe = new GrabSwipe('grind'), touchCircle = new StickCircle()
let grindTouch = null, grindStick = false
let stuntTouch = null,
  // The finger that bends his knees on the board.
  jumpTouch = null
const tiltPad = $('tiltPad'), tiltDrag = new TiltDrag()
let mode = 'loading',
  elapsed = 0,
  head = false,
  riderTap = null,
  carveNotice = null,
  mouse = null,
  pinch = null,
  stick = null,
  sx = 0,
  sy = 0
let last = 0,
  acc = 0,
  zoom = 0,
  currentHelp = '',
  overlayOrigin = '',
  frozen = false,
  fps = 0,
  frames = 0
// The test build starts with the clock stopped. See testControls below.
let held = import.meta.env.MODE === 'harness'
let quality = 1,
  cap = [1.35, 1.55, 1.85, 2.2][tier]
const pos = new T.Vector3(),
  target = new T.Vector3(),
  landing = new T.Vector3()
const setText = (el, text) => {
  if (el.textContent !== text) el.textContent = text
}
// Changing the canvas dimensions clears the back buffer immediately. A
// pacing decision happens AFTER drawing, and the next tick may be skipped.
// Keep the last image intact until we're about to replace it.
let viewportW = 1, viewportH = 1, resizePending = true
function setQuality(value) {
  if (quality === value) return
  quality = value
  resizePending = true
}
function fitForDraw() {
  if (!resizePending) return
  resizePending = false
  const w = Math.max(1, canvas.clientWidth),
    h = Math.max(1, canvas.clientHeight)
  const sameSize = viewportW === w && viewportH === h
  viewportW = w
  viewportH = h
  camera.aspect = w / h
  stage.classList.toggle('compact', w < 530)
  if (import.meta.env.MODE === 'harness') stage.classList.toggle('testLightGlass', presetURL.searchParams.get('glass') === 'light')
  const d = Math.min(
    cap,
    devicePixelRatio,
    Math.sqrt([920000, 1500000, 2450000, 4640000][tier] / (w * h)),
  )
  const ratio = Math.max(0.5, quality * d)
  if (!sameSize || ratio !== renderer.getPixelRatio() || !scene.userData.size) {
    renderer.setDrawingBufferSize(w, h, ratio)
    lens?.resize()
  }
  if (scene) renderer.getDrawingBufferSize((scene.userData.size ??= new T.Vector2()))
  camera.updateProjectionMatrix()
}
let knobPending = false, knobX = 0, knobY = 0
function paintKnob() {
  knobPending = false
  if (stick) knob.style.transform = `translate3d(${knobX}px, ${knobY}px, 0)`
}
function centerStick() {
  if (stick && run?.b?.autoCarve) carveInput(run.b, 0, false)
  stick = null
  sx = sy = 0
  knob.style.transform = ''
  touchCircle.reset()
  if (run?.b) {
    run.b.circle.reset()
    if (run.b.rail) railSweep(run.b, 0, 0)
    run.b.tapSide = 0
  }
}
function resetTilt(release) {
  if (release) tiltDrag.release(release)
  else tiltDrag.clear()
  tiltPad.classList.remove('held')
  tiltPad.style.removeProperty('--lean')
}
function clear() {
  bikeControls.clear()
  $('trickWheel').hidden = true
  if (run?.bike) run.bike.load = 0
  rearPointer = rearKey = null
  rearHintUntil = 0
  rear.reset()
  $('lookBack').setAttribute('aria-pressed', 'false')
  grindTouch = null
  grindStick = false
  $('grind').classList.remove('held')
  if (run?.b) run.b.grindInput = null
  handControl.clear()
  jumpStroke.clear()
  grabSwipe.clear()
  grindSwipe.clear()
  centerStick()
  if (run?.b) {
    const b = run.b
    b.revertRequest = b.tapTime = b.pitchUntil = 0
    // Losing focus cancels a held jump. Keep a launch already in progress.
    b.load = b.wind = 0
  }
  $('jump').classList.remove('loading')
  keys.clear()
  stuntTouch = jumpTouch = null
  $('stunt').classList.remove('held')
  resetTilt()
  mouse = pinch = riderTap = carveNotice = null
}
function screen(name) {
  if (mode !== name) {
    frames = fps = 0
    resetPacing()
    chartRequest++
    wake()
  }
  if (hudLayout.editing) hudLayout.cancel()
  // A fall has its own fixed recovery controls, even with a custom HUD.
  if (name !== 'play' || impact) hudLayout.leave()
  stage.classList.toggle('fallen', name === 'play' && !!impact)
  if (mode === 'settings') sound.stopPreview()
  if (mode === 'map' && name !== 'map') {
    chart.resetInput()
    model?.close()
  }
  mode = stage.dataset.screen = name
  if (camera?.view && name !== 'result') camera.clearViewOffset()
  clear()
  $('home').hidden = name !== 'home'
  $('replay').hidden = name !== 'replay'
  // Size the pad before the first touch, even if the HUD has yet to draw.
  if (name === 'play') stage.classList.toggle('boarding', run.mode === 'board' || run.mode === 'bike')
  $('hud').hidden = name !== 'play' || !!impact
  recoveryControls()
  $('overlay').hidden = !['pause', 'result', 'settings'].includes(name)
  $('levels').hidden = name !== 'select'
  if (name !== 'play') $('award').hidden = true
  document.querySelector('.tools').hidden = name !== 'home' && name !== 'play'
  $('map').hidden = name !== 'map'
  $('restart').hidden = name !== 'play'
  $('restart').setAttribute('aria-label', impact ? 'Reset to start' : 'Return to start')
  $('mute').hidden = name !== 'home'
  $('settings').hidden = $('offline').hidden = name !== 'home'
  $('menu').hidden = name !== 'play'
  $('lookBack').hidden = name !== 'play' || !!impact
  $('loading').hidden = !lost
  frozen = false
}
function place(start = run.start, home = false, quiet = false) {
  trip.clear()
  bikeRig?.reset()
  roost?.clear()
  footWake?.clear()
  debris?.clear()
  liftContact?.clear()
  resort?.cycling.clear()
  snag?.clear()
  resetPacing()
  if (home) course = null
  course?.reset()
  // The first gameplay mix will fade the score into the local ambience.
  if (!titleAudio()) silenceGame()
  tape.reset()
  acc = 0
  impact?.dispose()
  impact = null
  mist.visible = false
  const lane = inPark(typeof start === 'number' ? starts[start] : start) ? parkLine : null
  run.reset(start, home, lane?.right, lane?.ahead)
  if (run.start.bike != null) mountBike(run.start.bike)
  if (run.b && lane?.key === 'pipe') run.b.pipeAssist = true
  air.clearing.value.set(run.x, run.z, home ? 8 : 0)
  cheered = chained = 0
  resort.cabins.take(-1)
  slopes.take(null)
  slopes.reserve(lane?.key)
  forest.brush.clear()
  aloft.resetStrike()
  kit.reset()
  combo = null
  eyeLevel = run.y
  $('thread').classList.remove('show')
  screen(home ? 'home' : 'play')
  if (!home && run.snowy) snowGear()
  // Begin the readback before the first interactive frame. The collapsed
  // icon path creates neither a render target nor a vector index.
  if (!home && $('corner').dataset.hud !== 'hidden') {
    if (!corner) drawCorner()
    corner.prepare(run.x, run.z, run.bike ? 370 : run.b ? 1150 : 760)
    drawnAt = -9
  }
  if (!home) sound.start()
  freshTour()
  head = !home && preference('view', 'chase') === 'eyes'
  look.reset()
  zoom = 0
  if (home && !quiet) {
    // A direct link describes a specific place, independent of the last activity.
    const l = levels(run.bike ? 'bike' : 'free').find(l => l.start === run.start)
    if (l) {
      picked.mode = run.bike ? 'bike' : l.kind === 'board' || l.kind === 'foot' ? l.kind : 'free'
      shown = l
    } else shown = offer()
    picked.area = shown.area
    trail.clear()
    quick = { ...picked, shown }
    front(step)
  }
  $('award').hidden = true
  party?.stop()
  if (run.mode === 'air') {
    tape.reset(elapsed)
    tape.record(run, true)
    sound.event('jump', 0.6)
  }
  currentHelp = ''
}
function dialog(name, kicker, title, html, actions) {
  screen(name)
  $('kicker').textContent = kicker
  $('kicker').hidden = !kicker
  $('headline').textContent = title
  if (name === 'pause' || name === 'result') {
    // Reuse the launch photograph. Custom map spawns have no dedicated image.
    const location = course
      ? levels('clock').find(l => l.course.name === course.def.name)
      : levels('free').find(l => l.start === run.start)
    // Inline URL tokens otherwise resolve relative to the built CSS in assets/.
    const photo = location && new URL('./places/' + location.picture + '.webp', document.baseURI)
    $('overlay').style.setProperty('--scenery', photo ? 'url("' + photo.href + '")' : 'none')
  }
  $('moreStats').hidden = true
  $('details').classList.remove('open')
  $('back').setAttribute('aria-label', 'Close')
  $('back').querySelector('use').setAttribute('href', '#close')
  $('details').innerHTML = html
  $('details').scrollTop = 0
  const buttons = $('buttons')
  buttons.replaceChildren()
  buttons.closest('.dialog').scrollTop = 0
  let group, sections, row = buttons
  $('back').hidden = name === 'result'
  actions.forEach(([text, cb, sign, section, id], i) => {
    if (section !== group) {
      group = section
      row = buttons
      if (section) {
        row = document.createElement('div')
        row.className = 'actionGroup'
        row.setAttribute('role', 'group')
        row.setAttribute('aria-label', section)
        const title = document.createElement('h3')
        title.textContent = section
        row.append(title)
        if (!sections) {
          sections = document.createElement('div')
          sections.className = 'sections'
          buttons.append(sections)
        }
        sections.append(row)
      }
    }
    const b = document.createElement('button')
    if (id) b.id = id
    b.innerHTML = (sign ? icon(sign) : '') + '<span></span>'
    b.lastElementChild.textContent = text
    b.className = i ? 'soft' : 'hot'
    b.onclick = () => cb()
    row.append(b)
  })
  if (!(name === 'settings' && overlayOrigin === 'home')) silenceGame()
}
// Quality, sound and what else he can set. A new quality loads the mountain anew.
// All world choices stay in the same sheet as the picture and sound controls.
// Update the pressed state in place, keeping focus, scroll and pending quality.
function worldSettings() {
  return '<div id="worldSettings" hidden><h4>Time of day</h4>' + hours(times, daylight.kind) +
    '<h4>Riding on</h4>' + segments('gear', [['board', 'Snowboard'], ['ski', 'Skis']], run.gear) +
    '<h4>Snow</h4>' + segments('snow', [['groomed', 'Groomed'], ['powder', 'New snow'], ['hard', 'Hard and fast']], preference('snow', 'groomed')) +
    lever('safe', 'No falls', run.ride.safe, 'Stay on your feet while riding') + '</div>'
}
function bindWorld() {
  const root = $('worldSettings')
  for (const key of ['time', 'gear', 'snow']) {
    const group = root.querySelectorAll('[data-' + key + ']')
    for (const b of group) b.onclick = () => {
      choose[key](b.dataset[key])
      for (const option of group) option.setAttribute('aria-pressed', option === b)
      still()
    }
  }
  $('safe').onclick = () => {
    choose.safe(!run.ride.safe)
    $('safe').setAttribute('aria-checked', run.ride.safe)
  }
}
// The picture behind a dialog stands still, but it shows what he picked.
function still() {
  const { x, y, z } = run
  drawWorld(new T.Vector3(x, y, z), elapsed)
}
function settings() {
  overlayOrigin = mode
  let pending = tier
  const draw = () => {
    const limited = lowOnly()
    if (limited) pending = 0
    dialog(
      'settings',
      '',
      'Settings',
      '<div id="settingsTabs" class="segments" role="group" aria-label="Settings section">' +
        '<button id="gameSettings" aria-pressed="true">' + icon('gear') + 'Game</button>' +
        '<button id="worldTab" aria-pressed="false">' + icon('day') + 'World</button>' +
        '<button id="soundSettings" aria-pressed="false">' + icon('volume') + 'Sound</button></div>' +
        '<div id="deviceSettings"><button id="customizeHud">' + icon('gridIcon') +
        '<span>Customize HUD<small>Move, resize and fade controls</small></span>' + icon('backIcon') + '</button>' +
        '<h4>Picture</h4><div class="segments" role="group" aria-label="Picture quality">' +
        profiles.map(([name], i) => '<button' + (limited && i ? ' disabled' : '') + ' data-tier="' + i + '" aria-pressed="' + (i === pending) + '">' + name + '</button>').join('') +
        '</div><p class="aside">' + (limited ? 'Low is saved offline. Connect or install all graphics in Offline play.' : profiles[pending][1] + '.') +
        (pending === tier ? '' : overlayOrigin === 'home' ? ' Reloads the level.' : ' This flight ends, and the level reloads.') +
        '</p>' +
        lever('battery', 'Battery saver', saver, 'Limit play to 30 fps and refresh distant effects less often') +
        '<h4>Default camera</h4>' + segments('view', [['chase', 'Chase'], ['eyes', 'Helmet']], preference('view', 'chase')) +
        (touch ? lever('tiltSide', 'Tilt pad on left', stage.classList.contains('tiltOnLeft')) : '') +
        lever('cornerMap', 'Map in the corner', $('corner').dataset.hud !== 'hidden') +
        (document.fullscreenEnabled ? lever('full', 'Full screen', document.fullscreenElement) : '') +
        lever('perf', 'Show frame rate', statsVisible) +
        (statsVisible ? timingPanel(stats, saver, session) : '') +
        '</div>' + worldSettings() + mixer(),
      [
        pending === tier
          ? ['Done', back]
          : [
              'Reload in ' + profiles[pending][0],
              () => {
                if (pending && lowOnly()) return draw()
                save('tier', pending)
                presetURL.searchParams.set('detail', pending)
                if (run.start?.bike >= 0) presetURL.searchParams.set('bike', run.start.bike)
                else presetURL.searchParams.delete('bike')
                presetURL.searchParams.set('site', Math.max(0, run.index))
                location.replace(presetURL.href)
              },
            ],
      ],
    )
    document.querySelectorAll('[data-tier]').forEach((b) => (b.onclick = () => ((pending = +b.dataset.tier), draw())))
    const customize = $('customizeHud')
    customize.onclick = async () => {
      try {
        if (!editHud) await loadEditor()
        if (mode === 'settings' && customize.isConnected && !$('deviceSettings').hidden)
          hudLayout.open(overlayOrigin === 'pause' ? activityOf(run) : undefined)
      } catch (e) {
        if (mode === 'settings' && customize.isConnected && !$('deviceSettings').hidden) toolsUnavailable(e)
      }
    }
    function refreshReport() {
      const report = $('deviceSettings').querySelector('.timings')
      if (!report) return
      const open = report.open
      report.outerHTML = timingPanel(stats, saver, session)
      $('deviceSettings').querySelector('.timings').open = open
    }
    $('deviceSettings').onclick = async e => {
      if (e.target.id === 'resetTimes') {
        stats.reset()
        session.reset()
        refreshReport()
      } else if (e.target.id === 'copyTimes') {
        const text = timingText(stats, session, profiles[tier][0])
        const status = $('copyStatus'), field = status.nextElementSibling
        try {
          await navigator.clipboard.writeText(text)
          status.textContent = 'Report copied'
          field.hidden = true
        } catch {
          status.textContent = 'Select and copy the report below.'
          field.value = text
          field.hidden = false
          field.select()
        }
      }
    }
    $('battery').onclick = () => {
      saver = !saver
      save('battery', +saver)
      resetPacing()
      $('battery').setAttribute('aria-checked', saver)
      refreshReport()
    }
    $('perf').onclick = () => (togglePerf(), draw())
    bindSettingsTabs()
    bindWorld()
    bindMixer()
    if (touch) $('tiltSide').onclick = () => {
      const left = stage.classList.toggle('tiltOnLeft')
      save('tiltSide', left ? 'left' : 'right')
      $('tiltSide').setAttribute('aria-checked', left)
    }
    $('cornerMap').onclick = () => {
      cornerSize($('corner').dataset.hud === 'hidden' ? 'small' : 'hidden')
      draw()
    }
    document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => (save('view', b.dataset.view), (head = b.dataset.view === 'eyes'), draw())))
    if ($('full'))
      $('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen()).then(draw, () => {})
  }
  // The dialog is drawn again and again, but he came from one place only.
  draw()
}
// Keep the sound controls mounted so a drag never loses focus or scroll position.
function mixer() {
  return '<div id="mixControls" hidden>' + lever('sound', 'All sound', sound.enabled) +
    '<label for="mixVolume">Master <output id="mixLevel" for="mixVolume"></output></label>' +
    '<input class="fader" id="mixVolume" type="range" min="0" max="100" step="1" aria-label="Master volume"></div>' +
    '<div id="mixChannels" role="group" aria-label="Individual sounds" hidden>' +
    channels.map(([key, label]) =>
      '<div class="channel">' +
        '<button role="switch" data-channel="' + key + '" aria-label="' + label + '">' + icon('volume') + '</button>' +
        '<label for="level-' + key + '">' + label + '</label>' +
        '<input class="fader" id="level-' + key + '" type="range" min="0" max="100" step="1" data-level-key="' + key + '">' +
        '<output for="level-' + key + '" aria-hidden="true"></output>' +
      '</div>'
    ).join('') + '</div>'
}
function bindSettingsTabs() {
  const sections = { gameSettings: 'deviceSettings', worldTab: 'worldSettings', soundSettings: 'mixChannels' }
  for (const id of Object.keys(sections)) $(id).onclick = () => {
    if (id !== 'soundSettings') sound.stopPreview()
    else {
      const panel = $('mixControls')
      sound.preparePreview().catch(e => {
        if (mode === 'settings' && panel.isConnected && !panel.hidden) toolsUnavailable(e)
      })
    }
    $('mixControls').hidden = id !== 'soundSettings'
    for (const [tab, panel] of Object.entries(sections)) {
      $(tab).setAttribute('aria-pressed', tab === id)
      $(panel).hidden = tab !== id
    }
  }
}
function bindMixer() {
  let lastChannel = 'wind'
  const preview = id => {
    if (sound.level(id)) lastChannel = id
    sound.preview(id)
  }
  $('sound').onclick = () => hush()
  $('mixVolume').oninput = () => {
    sound.volume = $('mixVolume').valueAsNumber / 100
    if (sound.enabled && sound.volume && sound.ctx?.state !== 'running') sound.start()
    // The title has its own live soundtrack. A paused run is otherwise silent.
    if (!titleAudio()) {
      const id = sound.mix[lastChannel] ? lastChannel : channels.find(([key]) => sound.mix[key])?.[0]
      if (id) preview(id)
    }
  }
  $('mixChannels').onclick = (event) => {
    const key = event.target.closest('[data-channel]')?.dataset.channel
    if (key) sound.setChannel(key, !sound.mix[key])
  }
  for (const slider of $('mixChannels').querySelectorAll('input')) bindChannel(slider, preview)
  syncSound()
}
function bindChannel(slider, preview) {
  const key = slider.dataset.levelKey
  const adjust = level => {
    sound.setLevel(key, level)
    preview(key)
  }
  // Some browsers seek as soon as a finger lands on the track, even
  // when the next event is a scroll. Wait for a tap or horizontal drag.
  let touch
  slider.onpointerdown = e => {
    if (e.pointerType === 'touch') touch = { x: e.clientX, y: e.clientY, id: e.pointerId }
  }
  slider.onpointermove = e => {
    if (touch?.id !== e.pointerId || touch.scroll) return
    const dx = Math.abs(e.clientX - touch.x), dy = Math.abs(e.clientY - touch.y)
    if (Math.max(dx, dy) < 5) return
    if (dy > dx) touch.scroll = true
    else touch = null
  }
  slider.onpointerup = e => {
    if (touch?.id !== e.pointerId) return
    if (!touch.scroll) adjust(touch.level ?? sound.level(key))
    touch = null
  }
  slider.onpointercancel = slider.onlostpointercapture = () => { touch = null }
  slider.oninput = () => {
    const level = slider.valueAsNumber / 100
    if (!touch) return adjust(level)
    touch.level = level
    slider.value = Math.round(sound.level(key) * 100)
  }
}
function showLevel(slider, output, volume) {
  const percent = Math.round(volume * 100)
  if (slider.valueAsNumber !== percent) slider.value = percent
  const label = percent + '%'
  if (output.value === label) return
  slider.style.setProperty('--level', label)
  slider.setAttribute('aria-valuetext', label)
  output.value = label
}
function syncChannel(key) {
  const slider = $('level-' + key)
  if (!slider) return
  const button = slider.parentElement.querySelector('button')
  const on = sound.mix[key]
  button.setAttribute('aria-checked', on)
  button.title = (on ? 'Mute ' : 'Unmute ') + button.getAttribute('aria-label')
  button.querySelector('use').setAttribute('href', on ? '#volume' : '#quiet')
  showLevel(slider, slider.nextElementSibling, sound.level(key))
}
function syncSound(key) {
  if (key) return syncChannel(key)
  const button = $('mute')
  const on = sound.enabled && sound.volume > 0
  const playing = on && sound.ctx?.state === 'running'
  const name = playing ? 'Mute sound' : on ? 'Play sound' : 'Unmute sound'
  button.setAttribute('aria-label', name)
  button.title = name + ' (U)'
  button.querySelector('use').setAttribute('href', playing ? '#volume' : on ? '#playSound' : '#quiet')
  button.querySelector('span').textContent = playing ? 'Sound on' : on ? 'Play sound' : 'Sound off'
  button.classList.toggle('muted', !on)
  if ($('pauseSound')) {
    $('pauseSound').setAttribute('aria-pressed', on)
    $('pauseSound').querySelector('span').textContent = on ? 'Sound on' : 'Sound off'
    $('pauseSound').querySelector('use').setAttribute('href', on ? '#volume' : '#quiet')
  }
  if (!$('mixControls')) return
  $('sound').setAttribute('aria-checked', on)
  showLevel($('mixVolume'), $('mixLevel'), sound.volume)
  for (const [id] of channels) syncChannel(id)
}
function hush(unlock = false) {
  // A fresh browser window needs a gesture before it can play anything.
  // Its first tap on the speaker should unlock the mix instead of muting.
  sound.enabled = !sound.enabled || !sound.volume || (unlock && sound.ctx?.state !== 'running')
  if (!sound.volume) sound.volume = 0.8
  if (sound.enabled) sound.start()
  syncSound()
}
// --- The home screen: the mountain itself, at the place where he would start.
let shown = null
const nameOf = (l) => (l.course ? 'run.' : '') + l.name
// The heights along the way to the target, through the rings if there are any.
const wayDown = new WeakMap()
function profile(l) {
  const key = l.course ?? l.start
  if (wayDown.has(key)) return wayDown.get(key).ground
  const s = l.start,
    goal = fields[l.course?.goal] ?? goalOf(s),
    gates = (l.course?.gates ?? []).map((g) => (Array.isArray(g) ? g : [sights[0].arches[g].x, sights[0].arches[g].z])),
    line = l.kind === 'bike' ? resort.places.trails[s.bike].points : [[s.x, s.z], ...gates, [goal.x, goal.z]],
    along = [0]
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
  const far = along.at(-1),
    N = 64,
    ground = Array.from({ length: N + 1 }, (_, k) => {
      const d = (far * k) / N
      let i = 1
      while (i < line.length - 1 && along[i] < d) i++
      const t = (d - along[i - 1]) / (along[i] - along[i - 1] || 1)
      return world.height(line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t)
    })
  ground[0] = s.altitude ?? ground[0] + (s.air ?? 0)
  wayDown.set(key, { ground, far })
  return ground
}
function remembered(list, area) {
  const mine = list.filter((l) => l.area === area),
    last = preference('at.' + picked.mode + '.' + area, '')
  return mine.find((l) => nameOf(l) === last) ?? mine.find((l) => l.main) ?? mine[0]
}
// Which place the home screen offers. The way to play comes first, then the side.
function offer(list = levels(picked.mode)) {
  return remembered(list, picked.area) ?? remembered(list, list[0].area)
}
// Rebuild just the current screen. On Back, recover the choice and list
// position from this visit, even if the player never launched there.
const trail = new Map()
let step = 'activity', quick
function previewProfile(l) {
  const ground = profile(l), { far } = wayDown.get(l.course ?? l.start)
  return '<div id="descent">' + descent(ground, [fmt(ground[0]) + ' m', fmt(ground[0] - ground.at(-1)) + ' m down, ' + (far / 1000).toFixed(1) + ' km out']) + '</div>'
}
function front(next, keyboard = false) {
  const root = $('launch'), same = step === next
  const scroll = same ? root.querySelector('.starts')?.scrollTop : trail.get(next)?.scroll
  step = $('home').dataset.step = next
  if (step === 'activity') {
    shown = quick.shown
    picked.mode = quick.mode
    picked.area = quick.area
  }
  $('prevStep').hidden = step === 'activity'
  root.innerHTML = launchMenu({
    step, ...picked, shown, equipment: run.gear, height: heightOf, best: bestOf,
    profile: previewProfile, line: inPark(shown.start) ? parkLine : null, lines: parkLines,
  })
  if (!same) root.scrollTop = 0
  const list = root.querySelector('.starts')
  if (list) list.scrollTop = scroll ?? 0
  const previous = trail.get(step)
  const active = previous && root.querySelector(previous.selector)
  if (active) {
    active.setAttribute('aria-current', 'true')
    if (!same) active.scrollIntoView({ block: 'nearest' })
  }
  if (keyboard) (active ?? root.querySelector('#enter, .launchBody button'))?.focus()
}
// Only prime the likely next effects, one material group per idle slot.
// Compiling the entire scene here would include thousands of distant meshes.
const prepared = new WeakSet()
let effectRequest = 0
function prepareEffects(activity) {
  if (saver || !window.requestIdleCallback || !renderer.extensions.has('KHR_parallel_shader_compile')) return
  const index = ++effectRequest
  const effects = activity === 'board'
    ? [slopes.dust.mesh, kit.track.mesh, debris.mesh]
    : [pilot.root.getObjectByName('Parachute'), mist, debris.mesh]
  const next = async deadline => {
    if (mode !== 'home' || document.hidden || lost || saver || effectRequest !== index) return
    if (deadline.timeRemaining() >= 5) {
      const effect = effects.shift()
      if (effect && !prepared.has(effect)) {
        prepared.add(effect)
        try { await renderer.compileAsync(effect, camera, scene) }
        catch { prepared.delete(effect) }
      }
    }
    if (effects.length) requestIdleCallback(next)
  }
  requestIdleCallback(next)
}
function launchClick(e) {
  const b = e.target.closest('button')
  if (!b || mode !== 'home') return
  const { activity, mode: way, area, start, gear, lane } = b.dataset
  if (b.id === 'enter') return go(shown)
  if (b.id === 'places') return select()
  if (b.id === 'homeMap' || b.id === 'homeModel') return menuMap(b.id === 'homeModel')
  const proceed = next => {
    const key = { activity: 'activity', mode: 'mode', maps: 'area', starts: 'start' }[step]
    trail.set(step, {
      selector: '[data-' + key + '="' + b.dataset[key] + '"]',
      scroll: $('launch').querySelector('.starts')?.scrollTop,
    })
    trail.delete(next)
    front(next, !e.detail)
  }
  if (activity) prepareEffects(activity)
  if (activity === 'flight') return proceed('mode')
  if (way || activity) {
    picked.mode = way || activity
    if (picked.mode === 'board' || picked.mode === 'bike') {
      picked.area = picked.mode === 'bike' ? 'fjord' : 'ice'
      return proceed('starts')
    }
    return proceed('maps')
  }
  if (area) {
    picked.area = area
    return proceed('starts')
  }
  if (start !== undefined) {
    shown = launches(picked.mode).filter(l => l.area === picked.area)[+start]
    if (shown.area === 'ice' && !held) snowGear()
    if (shown.start !== run.start) place(shown.start, true, true)
    return proceed('ready')
  }
  if (gear || lane) {
    if (gear) choose.gear(gear)
    else {
      selectLine(lane)
      place(shown.start, true, true)
    }
    front(step)
    if (!e.detail) $('launch').querySelector(gear ? '[data-gear][aria-pressed=true]' : '[data-lane][aria-pressed=true]')?.focus()
  }
}
function menuMap(model) {
  let target = null
  if (mode === 'select') target = remembered(levels(picked.mode), picked.area)?.start
  else if (step === 'starts') target = trail.has('starts') ? shown.start : remembered(launches(picked.mode), picked.area)?.start
  else if (step === 'ready' && !model) target = run
  const flight = (mode === 'home' && step === 'mode') || !['foot', 'board', 'bike'].includes(picked.mode)
  const atlas = flight ? 'base' : 'trails'
  openMap(model ? 'model' : atlas, target)
}
function go(l) {
  save('mode', picked.mode)
  save('area', l.area)
  save('at.' + picked.mode + '.' + l.area, nameOf(l))
  // He stands there already, so there is nothing to hide.
  if (mode === 'home' && run.start === l.start && !l.course) return place(l.start)
  l.course ? race(courses.indexOf(l.course), picked.mode === 'clock') : begin(l.start)
}
function select(way) {
  if (mode !== 'map' && mode !== 'select') overlayOrigin = mode
  if (typeof way === 'string') picked.mode = way
  const list = levels(picked.mode)
  if (!list.some((l) => l.area === picked.area)) picked.area = list[0].area
  save('mode', picked.mode)
  save('area', picked.area)
  screen('select')
  if (overlayOrigin !== 'home') silenceGame()
  const mine = list.filter((l) => l.area === picked.area),
    sorts = Object.keys(kinds).filter((k) => mine.some((l) => l.kind === k))
  if (!sorts.includes(picked.sort) || sorts.length < 2) picked.sort = 'all'
  $('levelMode').textContent = modeOf(picked.mode).name
  $('areas').innerHTML = tabs(list, picked.area)
  $('sorts').hidden = sorts.length < 2 || picked.mode !== 'free'
  $('sorts').innerHTML = chips([['all', 'All ' + mine.length], ...sorts.map((k) => [k, kinds[k].name, kinds[k].icon])], picked.sort, 'sort')
  $('shelf').innerHTML = shelf(list, picked.area, { mode: picked.mode, sort: picked.sort, best: bestOf, height: heightOf, profile })
  $('shelf').scrollTop = 0
  $('areas').querySelectorAll('button').forEach((b) => (b.onclick = () => ((picked.area = b.dataset.area), select())))
  $('sorts').querySelectorAll('button').forEach((b) => (b.onclick = () => ((picked.sort = b.dataset.sort), select())))
  $('shelf').querySelectorAll('[data-level]').forEach((b) => (b.onclick = () => go(list[+b.dataset.level])))
}
// What the cards say about a place: how high it is, and how well he has done.
const heightOf = ({ start: s, course: c }) => (c ? '' : (s.foot && !s.board ? 'At ' : 'Starts at ') + fmt(s.altitude ?? world.surface(s.x, s.z, s.inside ? -Infinity : Infinity) + (s.air ?? 0)) + ' m')
function bestOf({ start: s, course: c, name }) {
  if (s.bike != null) {
    const t = Number(preference('mtb.' + name, 0))
    const points = Number(preference('style.' + name, 0))
    return t ? 'Best ' + clock(t) : points ? fmt(points) + ' pts' : ''
  }
  if (c && picked.mode === 'clock') {
    const t = Number(preference('clock.' + name, 0))
    return t ? 'Best ' + clock(t) + (medal(c.par, t) ? ' · ' + medal(c.par, t) : '') : ''
  }
  const best = c ? record('race.' + name, 0).best : picked.mode === 'target' ? record('target.' + name, 0).best : record('best.' + starts.indexOf(s), 0).best
  return best ? 'Best ' + fmt(best) + (c || picked.mode === 'target' ? ' points' : ' m') : ''
}
// The way to play and the side of the mountain he chose last.
const picked = { mode: preference('mode', 'free'), area: preference('area', 'fjord'), sort: 'all' }
// --- The map: every start on it, and a pin that can go anywhere.
let chart = null,
  model = null,
  book = null,
  corner = null,
  chartFrom = 'home',
  drop = 800,
  pinned = null
// The same three steps on the small moving map and the full-screen atlas.
const nextHud = { full: 'small', small: 'hidden', hidden: 'full' }
function sizeMapHud(view, button, name, size, symbol) {
  const verb = { full: 'Minimize', small: 'Hide', hidden: 'Show' }[size]
  view.dataset.hud = size
  button.title = verb + ' ' + name
  button.setAttribute('aria-label', button.title)
  button.querySelector('use').setAttribute('href', '#' + (symbol ?? verb.toLowerCase() + 'Map'))
}
function cornerSize(size, remember = true) {
  const symbol = { full: 'shrinkCorner', small: 'hideMap', hidden: 'restoreCorner' }[size]
  sizeMapHud($('corner'), $('cornerMode'), 'corner map', size, symbol)
  if (size === 'hidden') corner?.reset()
  cornerWidth = cornerHeight = 0
  if (remember) save('corner', size)
  drawnAt = -9
}
function atlasSize(size) {
  sizeMapHud($('map'), $('mapHud'), 'map controls', size)
  chart.stale = true
}
function showMapStyle(open) {
  $('mapStyle').hidden = !open
  $('mapLook').setAttribute('aria-expanded', open)
  chart.stale = true
  if (open) mapStyle()
}
let chartRequest = 0
async function openMap(layer, target = null) {
  if (mode === 'map') return
  if (!MountainMap) {
    const from = mode
    // Never leave a live descent unattended while waiting for the atlas.
    if (from === 'play') pause()
    const request = ++chartRequest, waiting = mode
    try { await loadAtlas() } catch (e) {
      if (request === chartRequest && waiting === mode) toolsUnavailable(e)
      return
    }
    if (request !== chartRequest || waiting !== mode) return
    if (from === 'play') screen('play')
  }
  chartFrom = mode
  if (!chart) drawChart()
  screen('map')
  sound.update(0, 0, false, 0)
  chosen(null)
  seekOnMap(false)
  const { x, z } = run,
    cold = frostland(x, z) > 0.5
  chart.you.style.setProperty('--turn', (run.b?.way ?? run.yaw) + 'rad')
  chart.move(chart.here, x, z)
  chart.here.off = chartFrom === 'home' || (chartFrom === 'select' && overlayOrigin === 'home')
  if (typeof layer !== 'string') layer = cold || run.b || run.bike || run.start?.foot ? 'trails' : 'base'
  chart.explored = false
  atlasLayer(layer, true, target)
}
function atlasLayer(key, opening = false, target = null) {
  const panel = $('map'), base = key === 'base', miniature = key === 'model'
  if (!opening && panel.dataset.layer === key) return
  chart.resetInput()
  if (opening) atlasSize('full')
  panel.classList.toggle('model', miniature)
  panel.querySelectorAll('[data-atlas]').forEach(b => b.setAttribute('aria-pressed', b.dataset.atlas === key))
  panel.dataset.layer = key
  seekOnMap(false)
  showMapStyle(false)
  $('mapFind').lastElementChild.textContent = base ? 'Find a flight, launch or place' : 'Find a run, lift or place'
  const gestures = touch
    ? 'Drag to pan · Pinch to zoom\nTwo fingers to rotate or tilt'
    : 'Drag to pan · Scroll to zoom · Right-drag to rotate or tilt'
  const hint = miniature ? gestures : base ? 'Pick a flight path or a launch point' : 'Tap a run or choose your own start'
  const zoomHint = miniature ? '\nDouble tap to zoom in\nTriple tap to zoom out' : '\nDouble tap to zoom in · Triple tap to zoom out'
  setText($('mapHint'), hint + (touch ? zoomHint : ''))
  if (miniature) {
    if (target) return model.open(target.x, target.z, null, target.yaw, 1250)
    const mid = pinned?.points?.[pinned.points.length >> 1]
    const [x, z] = mid ? [mid[0], mid[2]] : pinned ? [pinned.x, pinned.z] :
      chart.explored ? chart.worldOf(innerWidth / 2, innerHeight / 2) : [run.x, run.z]
    const here = !pinned && !chart.explored
    model.open(x, z, here && !world.within(x, run.y, z) ? run.y : null, here ? run.yaw : chart.turn,
      here ? (run.b ? 205 : 580) : Math.min(1600, chart.span * .56))
    return
  }
  model.close()
  chosen(null)
  const snow = frostland(run.x, run.z) > .5 && run.x > -3900
  if (target) chart.look(target.x, target.z, 3200, base ? 0 : Math.PI * .95, LEAN)
  else if (base) {
    if (opening && chartFrom !== 'home') chart.look(run.x, run.z, 3600, 0, .62)
    else chart.look(180, 300, Math.min(14300, Math.max(9950, 8200 * innerWidth / innerHeight)), 0, .35)
  } else if (snow || !opening) chart.look(-3300, -2600, 2180, Math.PI * .95, LEAN)
  else chart.look(run.x, run.z, 3400, 0, LEAN)
  chart.explored = !!target
  for (const m of chart.marks) {
    const cls = m.node.classList
    if (m.layer) m.off = m.layer !== key
    else if (cls.contains('arch')) m.off = !base
    else if (cls.contains('run')) m.off = base
  }
  for (const path of chart.flights) path.userData.off = !base
  paintRuns()
}
function closeMap() {
  if (chartFrom === 'select') screen('select')
  else if (chartFrom === 'play') resume()
  else if (chartFrom === 'pause') {
    screen('play')
    pause()
  } else if (chartFrom === 'result') result()
  else screen('home')
}
function drawChart() {
  chart = new MountainMap(renderer, atlas, ground.uniforms, $('map'), world.height, { onPick: pin })
  model = new Diorama($('modelPane'), renderer, scene, camera,
    (x,z) => Math.max(0, world.height(x,z), park.top(x,z), world.river(x,z)),
    (point, finish) => {
      // The helmet view normally hides the pilot from its own camera.
      const visible = pilot.root.visible
      if (!impact && !run.bike) pilot.root.visible = true
      try {
        drawWorld(point, elapsed, 0, finish)
        if (sights.some(s => s.needsMapDraw?.())) model.refresh()
      }
      finally { pilot.root.visible = visible }
    }, world)
  for (const event of ['wheel','pointerdown']) chart.el.addEventListener(event, e => {
    if (model.display) model.taps.cancel()
    else if (!e.target.closest('button:not(.mark),.card,input')) chart.explored = true
  })
  chart.topo = preference('map', 'topo') === 'topo'
  const node = (cls, html, tag = 'div') => {
    const n = document.createElement(tag)
    n.className = 'mark ' + cls
    n.innerHTML = '<span>' + html + '</span>'
    $('marks').append(n)
    return n
  }
  const icon = (name) => '<svg><use href="#' + name + '" /></svg>'
  for (const o of sights[0].arches) chart.mark(node('arch', icon('ring')), o.x, o.z, 2100)
  for (const f of fields) chart.mark(node('goal', icon('ring') + '<b>Landing target</b>'), f.x, f.z)
  for (const [name, x, z] of resort.lift.stations.map((t, i) => [['Top station', '', 'Valley station'][i], t.x, t.z]).filter((q) => q[0])) chart.mark(node('name', name), x, z, 3000).layer = 'trails'
  for (const [name, x, z] of [['The gorge', 300, -3250], ['Fjord', 700, -5500], ['Bike trails', -150, -2150], ['The Narrows', 3010, -2560], ['Glacier', -3900, -700], ['Frost gorge', -4620, -2050], ['Ski resort', -3060, -1900], ['Spruce Lake', -78, 4322], ['Columbine Basin', 960, 3400], ['Aspens', 480, 6250]]) chart.mark(node('area', name), x, z, 7000)
  // The runs and lifts by name, once he looks close enough to choose one.
  for (const r of [...book.lifts, ...book.runs]) {
    const [x, y, z] = r.points[Math.floor(r.points.length * (r.kind === 'lift' ? 0.62 : 0.45))],
      b = node('name run ' + r.kind, '<i></i>' + r.name, 'button')
    b.onclick = () => chosen(r)
    r.mark = chart.mark(b, x, z, r.kind === 'powder' ? 2300 : 4300, y)
  }
  starts.forEach((s) => {
    const b = node('start ' + (s.air ? 'air' : s.board ? 'snow' : s.foot ? 'foot' : 'cliff'), icon(s.air ? 'chute' : s.board ? 'ski' : s.foot ? 'boot' : 'wings') + '<b>' + s.name + '</b>', 'button')
    b.onclick = () => chosen(s)
    chart.mark(b, s.x, s.z, s.air ? 4400 : s.board ? 3600 : 5700).layer = s.board || (s.foot && !s.air) ? 'trails' : 'base'
  })
  for (const {start: s} of levels('bike')) {
    const b = node('start bike', icon('mtbIcon') + '<b>' + s.name + '</b>', 'button')
    b.onclick = () => chosen(s)
    chart.mark(b, s.x, s.z, 3700).layer = 'trails'
  }
  chart.you = node('you', '<i></i>')
  chart.here = chart.mark(chart.you, 0, 0)
  chart.pin = node('pin', icon('pin'))
  chart.spot = chart.mark(chart.pin, 1e7, 0)
  // Roads, trails and lifts as lines that keep their width.
  const { roads, trails, stream, river, creeks, melt, tunnels, high } = resort.places
  chart.line([stream, river, ...creeks, ...melt], { color: '#58b4d6', width: 1.7 })
  chart.line(Object.values(tunnels), { color: '#1590c4', width: 3.6, dash: 5 })
  chart.line(roads, { color: '#f4e6c4', edge: '#7a6a4a', width: 1.4 })
  chart.walks = chart.line(trails.map((t) => t.points), { color: '#e98a2c', width: 1.8, dash: 5 })
  chart.line([high.rail.filter((r) => !r[4])], { color: '#3b2a20', width: 2.6, dash: 3 })
  chart.powder = chart.line(book.runs.filter((r) => r.kind === 'powder').map((r) => r.points), { solid: true, color: colours.powder, width: 2.4, dash: 4, from: 5200 })
  const ridden = book.runs.filter((r) => r.kind !== 'powder')
  chart.easy = ['blue', 'red', 'black', 'park'].flatMap((k) => chart.line(ridden.filter((r) => r.kind === k).map((r) => r.points), { solid: true, color: colours[k], width: k === 'park' ? 5 : 3, edge: '#ffffff', over: k === 'black' ? 0.2 : 0 }))
  const slope = new Map(ridden.map((r) => [r.points, r.slope]))
  chart.steep = chart.line([...slope.keys()], { solid: true, width: 4, edge: '#ffffff', paint: (way, i) => new T.Color(...steepColour(slope.get(way)[i]).map((v) => v / 255)).convertSRGBToLinear().toArray() })
  chart.chairs = chart.line(book.lifts.map((l) => l.points), { solid: true, color: colours.lift, width: 2.4, edge: '#ffffff', over: 2 })
  // Keep the ink continuous across small rock faces and raised takeoffs.
  for (const path of [...chart.chairs, ...chart.powder, ...chart.easy, ...chart.steep]) path.material.depthTest = false
  // Draw the route through the actual gates. Drape it over the survey so
  // that zooming and tilting preserve the path into the landing field.
  chart.paths = []
  chart.flights = courses.flatMap((c,i) => {
    const start = starts[c.start]
    const gates = c.gates.map(g => Array.isArray(g) ? { x:g[0], z:g[1] } : sights[0].arches[g])
    const way = [], points = [start, ...gates, fields[c.goal ?? 0]]
    for (let j=1;j<points.length;j++) {
      const a = points[j-1], b = points[j], count = Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/28)
      for (let k=0;k<count;k++) way.push([mix(a.x,b.x,k/count), mix(a.z,b.z,k/count)])
    }
    way.push([points.at(-1).x,points.at(-1).z])
    const anchor = [.32, .69, .40, .73, .27, .62, .32, .68]
    const [x,z] = way[Math.floor(way.length * (anchor[i] ?? .5))]
    const btn = node('name run flight', '<i></i>'+c.name, 'button')
    const marker = chart.mark(btn,x,z)
    marker.layer = 'base'
    const path = { name:c.name, kind:'flight', note:c.note, flight:i, mark:marker, x,z }
    const color = i%2 ? '#942377' : '#006685'
    btn.querySelector('i').style.background = color
    chart.paths.push(path)
    btn.onclick = () => chosen(path)
    path.segments = chart.line([way], { color, width:3.5, dash:8, edge:'#fff', over:4 })
    return path.segments
  })
  for (const path of chart.flights) path.material.depthTest = false
  paintRuns()
}
// By how hard they are said to be, or by how steep they really are.
function paintRuns() {
  const steep = preference('runs', 'sign') === 'steep'
  const base = $('map').dataset.layer === 'base'
  for (const l of [...chart.chairs, ...chart.powder, ...chart.walks]) l.userData.off = base
  for (const l of chart.easy) l.userData.off = steep || base
  for (const l of chart.steep) l.userData.off = !steep || base
  chart.stale = true
}
// Paper or photograph, and the colours of the runs.
function mapStyle() {
  const card = $('mapStyle'),
    steep = preference('runs', 'sign') === 'steep'
  card.innerHTML =
    '<h4>Ground</h4>' + segments('map', [['photo', 'Photo'], ['topo', 'Topographic']], chart.topo ? 'topo' : 'photo') +
    '<h4>Run colors</h4>' + segments('runs', [['sign', 'Difficulty'], ['steep', 'Steepness']], steep ? 'steep' : 'sign') +
    (steep ? '<div class="ramp"><i style="background:' + rampCSS + '"></i><span>8°</span><span>25°</span><span>42°</span></div>' : '<div class="legend"><span class="run blue"><i></i>Easy</span><span class="run red"><i></i>Harder</span><span class="run black"><i></i>Expert</span><span class="run park"><i></i>Park</span><span class="run powder"><i></i>Off-piste</span><span class="run lift"><i></i>Lift</span></div>')
  card.querySelectorAll('[data-map]').forEach((b) => (b.onclick = () => (save('map', b.dataset.map), (chart.topo = b.dataset.map === 'topo'), mapStyle())))
  card.querySelectorAll('[data-runs]').forEach((b) => (b.onclick = () => (save('runs', b.dataset.runs), paintRuns(), mapStyle())))
}
// Everything that has a name, and what he types narrows it down.
function seekOnMap(open) {
  chart.stale = true
  $('mapList').hidden = !open
  $('mapFind').hidden = open || !!pinned
  if (!open) return $('mapSearch').blur()
  chosen(null)
  $('mapFind').hidden = true
  showMapStyle(false)
  const list = [...chart.paths, ...book.runs, ...book.lifts, ...levels('bike'), ...starts.map((s) => ({ kind: 'place', name: s.name, note: s.route, start: s }))]
  const show = () => {
    const words = $('mapSearch').value.trim().toLowerCase()
    $('mapFound').innerHTML = found(book, list, words, fmt)
    $('mapFound').querySelectorAll('[data-found]').forEach((b) => {
      b.onclick = () => {
        const p = list[+b.dataset.found]
        seekOnMap(false)
        const area = p.flight != null || p.start && !p.start.board && (!p.start.foot || p.start.air) ? 'base' : 'trails'
        if (area !== $('map').dataset.layer) atlasLayer(area)
        chosen(p.start ?? p)
        if (p.start) chart.go(p.start.x, p.start.z, Math.min(2200, chart.span), .14)
      }
    })
  }
  $('mapSearch').value = ''
  $('mapSearch').oninput = show
  show()
}
function pin(x, z) {
  if (!$('mapStyle').hidden) return showMapStyle(false)
  const far = Math.min(x - X0, X0 + SPAN - x, z - Z0, Z0 + DEEP - z) < 60
  setText($('mapHint'), far ? 'That is past the edge. Pick a place closer in' : 'Tap anywhere to pick a drop point')
  if (far) return chosen(null)
  const spot = standing(world, blocked, (a, b, y) => resort.level(a, b, y), x, z)
  chosen({ name: 'Drop point', x, z, spot, pin: true })
}
// The card at the foot of the map: what is picked, and ways to begin there.
function chosen(place_) {
  pinned = place_
  if (pinned && $('map').dataset.hud === 'small') atlasSize('full')
  const card = $('mapSelection'),
    p = place_
  $('mapCard').hidden = !p
  $('mapFind').hidden = !!p || !$('mapList').hidden
  chart.move(chart.spot, p?.pin ? p.x : 1e7, p?.pin ? p.z : 0)
  // Fade the other courses while inspecting a flight through its gates.
  for (const path of chart.paths) for (const l of path.segments)
    l.material.opacity = p?.flight == null || p === path ? 1 : .25
  chart.marks.forEach((m) => m.node.classList.toggle('chosen', !!p && (m === p.mark || (!p.pin && !p.mark && m.x === p.x && m.z === p.z))))
  chart.stale = true
  if (!p) return
  if (p.flight != null) {
    const c = courses[p.flight]
    chart.go(p.x,p.z,Math.min(chart.span,3600),.16)
    card.innerHTML = '<strong>'+c.name+'</strong><small>'+c.note+'</small><div class="ways"><button class="hot">Fly '+c.gates.length+' gates</button><button class="soft">Time trial</button></div>'
    card.querySelector('.hot').onclick = () => race(p.flight)
    card.querySelector('.soft').onclick = () => race(p.flight,true)
    return
  }
  if (p.points) return chosenRun(p, card)
  // Up from under the card.
  if (chart.screenOf(p.x, p.z)[1] > innerHeight * 0.6) chart.go(p.x, p.z, chart.span, 0.14)
  const ways = p.pin
    ? '<div class="ways">' +
      (p.spot ? '<button class="hot" data-go="foot">Stand here</button><button class="soft" data-go="bike">Bike</button>' : '') +
      '<button class="' + (p.spot ? 'soft' : 'hot') + '" data-go="air">Drop in</button></div><div class="heights"><span>from</span>' +
      [300, 800, 2000].map((h) => '<button data-height="' + h + '" class="' + (h === drop ? 'on' : '') + '">' + fmt(h) + ' m</button>').join('') +
      '</div>'
    : '<div class="ways"><button class="hot" data-go="start">Start here</button></div>'
  card.innerHTML =
    '<strong>' + p.name + '</strong><small>' + (p.pin ? describe(world, p.x, p.z) : p.route + ' · ' + fmt(p.altitude ?? world.height(p.x, p.z) + (p.air ?? 0)) + ' m') + '</small>' + ways
  card.querySelectorAll('[data-height]').forEach((b) => {
    b.onclick = () => {
      drop = +b.dataset.height
      card.querySelectorAll('[data-height]').forEach((o) => o.classList.toggle('on', o === b))
    }
  })
  card.querySelectorAll('[data-go]').forEach((b) => {
    b.onclick = () => {
      const way = b.dataset.go
      if (way === 'start') return begin(p)
      if (way === 'air') return begin(fromAbove(world, p.x, p.z, drop))
      const start = onFoot(world, p.spot, forest.clearView)
      if (way === 'bike') start.bike = -1
      begin(start)
    }
  })
}
// A run or a lift: how long, how steep, and on skis or on a board from the top.
function chosenRun(r, card, lane = r.key) {
  const mid = r.points[r.points.length >> 1],
    lift = r.kind === 'lift'
  chart.go(mid[0], mid[2], Math.max(900, r.length * 0.95), 0.2)
  card.innerHTML = runCard(r, book, run.gear, fmt)
  if (r.key === 'rails') {
    // A small overview cannot fit separate labels for the parallel lanes.
    const action = card.querySelector('[data-go]')
    const lanes = parkLines.filter(l => !['pro','cliff'].includes(l.key))
    action.parentElement.insertAdjacentHTML('beforebegin', segments('track', lanes.map(l => [l.key,l.label]), lane))
    card.querySelectorAll('.tiles,.descent').forEach(n => n.remove())
    const chooseLane = key => {
      const line = lineFor(key)
      card.querySelector('.runHead small').textContent = line.note
      action.textContent = 'Start at ' + line.label
      card.querySelectorAll('[data-track]').forEach(o => o.setAttribute('aria-pressed', o.dataset.track === key))
    }
    chooseLane(lane)
    card.querySelectorAll('[data-track]').forEach(b => b.onclick = () => chooseLane(b.dataset.track))
  }
  card.querySelectorAll('[data-gear]').forEach((b) => (b.onclick = () => {
    choose.gear(b.dataset.gear)
    chosenRun(r, card, card.querySelector('[data-track][aria-pressed="true"]')?.dataset.track)
  }))
  card.querySelector('[data-go]').onclick = () => {
    if (r.key) {
      selectLine(card.querySelector('[data-track][aria-pressed="true"]')?.dataset.track ?? r.key)
      return begin(starts.find(inPark))
    }
    const [x, , z] = r.points[lift ? 0 : 1],
      next = r.points[Math.min(5, r.points.length - 1)]
    begin(lift ? { name: r.name, route: 'At the foot of the lift', x: x + 9, z: z + 9, yaw: Math.atan2(-9, 9), foot: true } : { name: r.name, route: 'From the top', x, z, yaw: r.yaw ?? Math.atan2(next[0] - x, z - next[2]), foot: true, board: true })
  }
}
// Behind a curtain: a new place needs a frame or two to grow its trees.
function begin(start, then) {
  curtain(() => {
    course = null
    place(start)
    then?.()
    render(0)
  })
}
// The rings of a run, for points or against the clock.
function race(i, timed = false) {
  const def = courses[i],
    { arches, solid } = sights[0]
  begin(def.start, () => {
    course = new Course(def, def.gates.map((g) => hang(g, arches, solid, world.height, (x, z) => world.surface(x, z, -Infinity))), timed)
    if (timed) course.ahead = JSON.parse(preference('splits.' + def.name, '[]'))
  })
}
function startReplay() {
  if (!tape.duration || run.bike) return
  replayFrom = mode
  screen('replay')
  player.open()
  last = performance.now()
}
function closeReplay() {
  if (mode !== 'replay') return
  player.pause()
  // A replay temporarily poses the same pilot. Restore the live run exactly.
  if (impact) {
    impact.sync()
    pilot.root.getObjectByName('Container').scale.z = 1 - 0.42 * run.f.chute
    mist.visible = impact.water
    if (tape.splash) {
      mist.position.set(tape.splash.x, tape.splash.y + 0.035, tape.splash.z)
      mist.userData.start = tape.splash.t - tape.contact
    }
  } else mist.visible = false
  if (replayFrom === 'result') result()
  else {
    screen('play')
    pause()
  }
}
const tricks = (button, canopy) => [
  ['Barrel rolls', 'Hold ' + button + ' + ← →'],
  ['Front flips, backflips', button + (canopy ? ' + ↑ ↓' : ' + ↑, or ↙ ↘')],
  ...(canopy
    ? [['Corkscrew', button + ' + a corner']]
    : [
        ['Tornado dive', button + ' + ↖ ↗'],
        ['Upside down, and back', button + ' + ↓'],
      ]),
]
// On the board the stick is his body. What he does with it has names, and no
// buttons.
const boardHelp = (sides, up, down, jump, grab, off) => [
  ['Carve, and spin in the air', sides],
  ['Auto-carve at 20 mph (≈32 km/h)', (grab === 'Grab' ? 'Double-tap' : 'Double-click') + ' the rider in chase view. Steer left or right. Jump or push up to stop.'],
  ['Faster, and front flip in the air', up],
  ['Turn across and brake, and backflip in the air', down],
  ['Jump', grab === 'Grab' ? 'Pull Jump down and flick up, or hold and release' : jump + '. Hold it longer to go higher'],
  ['Spin 180°', 'Tap left or right as you jump. Hold to keep turning'],
  ['Line up a landing', 'Release your turn early. The rider needs time to straighten out.'],
  ...(grab === 'Shift' ? [] : [['Slow spin or flip', 'Push partway. Move farther to rotate faster'], ['Cork', 'Tilt diagonally to set the rotation axis']]),
  ['Wind up a spin', grab === 'Grab' ? 'Flick up diagonally or lean as you jump' : 'Lean while you hold ' + jump],
  ['Grab in the air', 'Hold ' + grab + ' for ' + (run.gear === 'ski' ? 'Safety' : 'Indy')],
  ['Grab while steering a spin', grab === 'Grab' ? 'Drag Grab with your other thumb' : grab === 'LB' ? 'LB + right stick for the grab, left to spin' : 'Shift + arrows for the grab, A / D to spin'],
  ['Grab direction', 'Left for Mute · Right for Melon'],
  ['Hold and steer a grind', grab === 'Grab' ? 'Drag Grind toward the nose, tail or either side' : grab === 'LB' ? 'Hold X and move the right stick' : 'G + arrows for presses and slides'],
  ['180° turn', grab === 'Shift' ? 'Z on snow or in the air' : 'Circle the left stick in the air, or on snow to revert'],
  ['Rail slide or spin', sides + (grab === 'Shift' ? '. Tap to slide, hold to spin' : '. Push farther for a faster turn')],
  ['Turn during a grind', grab === 'Shift' ? 'Hold A or D while G and the arrows set the grind' : 'Hold the left stick sideways or sweep it. Center to hold the angle.'],
  ['Spin on or off', jump + ' before the rail or near its end, then steer'],
  ['Nose or tail press', up + ' / ' + down],
  ['Push, to get going', touch ? 'Tap the picture, or stick up' : 'F, or W'],
  ['Walk', off],
  ['Change equipment', 'Pause → Switch to ' + (run.gear === 'ski' ? 'board' : 'skis')],
]
function pause() {
  if (mode === 'replay') {
    player.pause()
    return
  }
  if (mode !== 'play') return
  pauseMenu()
}
function pauseMenu() {
  const canopy = !!run.f?.opening
  const parkOptions = !course && inPark(run.start)
  const snow = !course && (run.mode === 'board' || (run.start.board && (run.mode === 'walk' || run.mode === 'chair')))
  const skis = run.gear === 'ski'
  const swap = () => {
    const focus = padState.connected || $('pauseGear').matches(':focus-visible')
    choose.gear(skis ? 'board' : 'ski')
    // Refresh the active gear, action and controls without unpausing or respawning.
    pauseMenu()
    if (focus) $('pauseGear').focus()
  }
  const placeLabel = run.mode === 'board' && tour.name ? (run.b?.inPipe ? 'Superpipe' : tour.name) : run.start.name
  const cameraLabel = () => {
    $('pauseView').querySelector('span').textContent = head ? 'Helmet view' : 'Chase view'
    $('pauseView').setAttribute('aria-pressed', head)
  }
  dialog(
    'pause',
    course ? course.def.name + (course.timed ? ' · Time trial' : ' · Checkpoints')
      : placeLabel + (snow ? (skis ? ' · Skiing' : ' · Snowboarding') : ''),
    'Paused',
    '<div class="keys" hidden>' + rows(
      run.mode === 'bike' ? bikeHelp(touch, padState.connected)
      : run.mode === 'board'
        ? padState.connected
          ? boardHelp('Left stick sideways', 'Stick up', 'Stick down', 'A', 'LB', 'B')
          : touch
            ? boardHelp('Stick left / right', 'Stick up', 'Stick down', 'Jump', 'Grab', 'Stop, then tap Walk')
            : boardHelp('A / D', 'W', 'S', 'Space', 'Shift', 'B')
        : padState.connected
        ? [
            ['Move / look', 'Left / right stick'],
            ['Sprint', 'Left stick to the edge'],
            ['Jump · hold for height', 'A'],
            ['Flip, dive, deploy', 'A'],
            ['Dive / roll', 'RT / B'],
            ['Tilt, straight ahead', 'LT / RT'],
            ['View / center', 'Y / R3'],
            ...tricks('Bumper', canopy),
          ]
        : touch
          ? [
              ['Walk or fly', 'Left stick'],
              ['Sprint', 'Pull Jump down or push the stick to the edge'],
              ['Running jump', 'Flick Jump up while sprinting'],
              ['Look around', 'Drag the view'],
              [canopy ? 'Dive, flare' : 'Dive, pull up', 'Stick up, down'],
              ['Jump', 'Hold Jump for height, release to jump'],
              ['Flip', 'Tap Jump again in the air'],
              ['Dive', 'Tap Dive'],
              ['Open parachute', 'Tap Deploy'],
              ['Tilt, straight ahead', 'Drag the tilt pad sideways. Drag farther to lean more.'],
              ...tricks('Stunt', canopy),
            ]
          : [
              ['Move', 'W A S D'],
              ['Sprint / look', 'Shift / drag'],
              [canopy ? 'Dive, flare' : 'Dive, pull up', 'W, S'],
              ['Jump · hold for height', 'Space'],
              ['Flip, dive, deploy', 'Space'],
              ['Dive / roll', 'X / Q'],
              ['Tilt, straight ahead', 'Hold Q / E in the air'],
              ['View / center / restart', 'C / F / R'],
              ...tricks('Shift', canopy),
            ],
    ) + rows([['Look back', padState.connected ? 'Hold L3' : touch ? 'Hold the eye button' : 'Hold L']]) + '</div>',
    [
      ['Resume', resume, 'play'],
      ...(run.mode === 'walk' || run.mode === 'bike' || trip.hike > 20 || trip.ride > 20
        ? [['Trail log', () => pauseDetail('trip'), 'boot', 'Current run']] : []),
      ...((run.mode === 'walk' || run.mode === 'board' && run.speed < 2.5 && !run.b.air && !run.b.rail) && !course ? [['Mountain bike', () => { resume(); bikeSwitch() }, 'mtbIcon', 'Current run']] : []),
      ...(run.mode === 'bike' ? [
        ['Choose trail', () => select('bike'), 'gridIcon', 'Current run'],
        [run.bike.auto ? 'Stop auto ride' : 'Auto ride', () => { resume(); autoRide() }, 'mtbIcon', 'Current run'],
        ...(!run.bike.air && run.speed < 2.5 ? [['Explore on foot', () => { resume(); bikeSwitch() }, 'boot', 'Current run']] : []),
      ] : []),
      ...(snow ? [
        ['Choose run', () => pauseDetail('runs'), 'gridIcon', 'Snow', 'pauseRuns'],
        [skis ? 'Switch to board' : 'Switch to skis', swap, skis ? 'snowboard' : 'ski', 'Snow', 'pauseGear'],
        ['Park lines', () => pauseDetail('lines'), 'flag', 'Snow'],
        ['Map', openMap, 'chartIcon', 'Snow'],
      ] : []),
      ['Restart', () => (course ? race(courses.indexOf(course.def), course.timed) : place()), 'reset', 'Current run'],
      ...(!run.bike && tape.duration > 0 ? [['Replay', startReplay, 'film', 'Current run']] : []),
      ...(!snow && parkOptions ? [['Park lines', () => pauseDetail('lines'), 'flag', 'Current run']] : []),
      ...(snow ? [] : [
        ['Map', openMap, 'chartIcon', 'Mountain'],
        ['Places', () => select(course ? (course.timed ? 'clock' : 'rings') : undefined), 'gridIcon', 'Mountain'],
      ]),
      ['Camera', () => { switchCam(); cameraLabel() }, 'camera', 'Options', 'pauseView'],
      ['Sound', () => hush(), 'volume', 'Options', 'pauseSound'],
      ['Settings', settings, 'gear', 'Options'],
      ['Controls', () => pauseDetail('controls'), 'keysIcon', 'Options'],
      ['Main menu', home, 'house'],
    ],
  )
  cameraLabel()
  syncSound()
}
// From a place of his own choice it is the start on that side of the mountain.
function home() {
  step = 'activity'
  if (run.index >= 0 || run.start.bike >= 0) return place(run.start, true)
  picked.area = areaOf(run)
  place(offer().start, true)
}
// Browsing a run leaves the paused session untouched until a start is picked.
function startSnow(level) {
  picked.mode = 'board'
  picked.area = level.area
  go(level)
}
let pauseOpener
function pauseDetail(panel = null) {
  const details = $('details')
  if (panel) {
    const focus = document.activeElement
    pauseOpener = $('buttons').contains(focus) && (padState.connected || focus.matches(':focus-visible')) ? focus : null
  }
  details.classList.toggle('open', !!panel)
  details.querySelector('.keys').hidden = panel !== 'controls'
  $('parkLines')?.remove()
  $('snowRuns')?.remove()
  $('tripLog')?.remove()
  if (panel === 'trip') {
    const log = document.createElement('div')
    log.id = 'tripLog'
    const distance = d => d >= 1000 ? (d / 1000).toFixed(2) + ' km' : fmt(d) + ' m'
    const profile = trip.profile.length < 3 ? '' : descent(trip.profile)
    log.innerHTML = profile + tiles([
      ['On foot', distance(trip.hike)], ['By bike', distance(trip.ride)],
      ['Ascent', fmt(trip.climb) + ' m'], ['Descent', fmt(trip.down) + ' m'],
    ]) + '<div class="keys">' + rows([
      ['Moving time', clock(trip.moving)], ['High point', fmt(trip.high || run.y - .96) + ' m'],
      ['Top speed', fmt(trip.top * 3.6) + ' km/h'],
      ...(trip.ride > 0 ? [['Jumps', trip.jumps], ['Longest air', trip.longest.toFixed(2) + ' s'], ['Trick score', fmt(trip.points)]] : []),
    ]) + '</div>'
    details.append(log)
  }
  $('headline').textContent = ({ trip: 'Trail log', controls: 'Controls', lines: 'Park lines', runs: 'Choose a run' })[panel] ?? 'Paused'
  $('back').setAttribute('aria-label', panel ? 'Back to pause menu' : 'Close')
  $('back').querySelector('use').setAttribute('href', panel ? '#backIcon' : '#close')
  if (panel === 'runs') {
    const list = document.createElement('div')
    list.id = 'snowRuns'
    for (const level of launches('board')) {
      const b = document.createElement('button')
      b.dataset.run = level.picture
      const current = level.start === run.start
      if (current) b.setAttribute('aria-current', 'true')
      const note = inPark(level.start) ? 'Start at ' + parkLine.label : level.note
      b.innerHTML = '<img alt="" draggable="false" src="./places/' + level.picture + '.webp">' +
        '<span>' + level.name + '<small>' + note + '</small></span>' + icon(current ? 'reset' : 'play')
      b.setAttribute('aria-label', (current ? 'Restart at ' : 'Start at ') + level.name)
      b.onclick = () => startSnow(level)
      list.append(b)
    }
    const all = document.createElement('button')
    all.textContent = 'All places'
    all.onclick = () => select('free')
    list.append(all)
    details.append(list)
  }
  if (panel === 'lines') {
    const list = document.createElement('div')
    list.id = 'parkLines'
    for (const line of parkLines) {
      if (inPark(run.start) && line === parkLine) continue
      const b = document.createElement('button')
      b.dataset.line = line.key
      b.innerHTML = '<span>' + line.label + '<small>' + line.note + '</small></span>' + icon('play')
      b.onclick = () => {
        selectLine(line.key)
        if (inPark(run.start)) place()
        else startSnow(launches('board').find(l => inPark(l.start)))
      }
      list.append(b)
    }
    details.append(list)
  }
  details.closest('.dialog').scrollTop = 0
  details.scrollTop = 0
  if (pauseOpener) {
    if (panel) (details.querySelector('button') ?? $('back')).focus()
    else pauseOpener.focus()
  }
}
function resume() {
  sound.start()
  screen('play')
  last = performance.now()
}
function back() {
  if (mode === 'home' && step !== 'activity') {
    const prev = previousStep(step, picked.mode)
    if (prev === 'activity' && run.start !== quick.shown.start) place(quick.shown.start, true, true)
    front(prev, document.activeElement.matches(':focus-visible'))
  } else if (mode === 'map') closeMap()
  else if (mode === 'select' || mode === 'settings') {
    if (overlayOrigin === 'pause') {
      screen('play')
      pause()
    } else if (overlayOrigin === 'result') result()
    else {
      screen('home')
      if (step === 'ready') picked.area = shown.area
      front(step)
    }
  } else if (mode === 'pause') $('details').classList.contains('open') ? pauseDetail() : resume()
}
// Keeps the higher of a stored number and a new one.
function record(name, value) {
  let last = 0
  try {
    last = Number(localStorage.getItem('fall-line.' + name)) || 0
    if (value > last) localStorage.setItem('fall-line.' + name, String(value))
  } catch {}
  return { last, best: Math.max(last, value), fresh: value > last }
}
// The lowest of a stored time and a new one.
function fastest(name, value) {
  const last = Number(preference(name, 0)) || 0,
    fresh = !last || value < last
  if (fresh) save(name, value)
  return { last, best: fresh ? value : last, fresh }
}
// The head of the results: the number that counts, how it came about, and
// whether it is his best.
function report(safe) {
  const { landing } = run,
    art = landing?.points ? face(rings, landing, run.yaw) : ''
  if (course?.timed) {
    const done = safe && course.clocked(landing)
    if (!done) return ''
    const best = fastest('clock.' + course.def.name, done.time),
      won = medal(course.def.par, done.time)
    if (best.fresh && !done.missed) save('splits.' + course.def.name, JSON.stringify([...course.marks.map((m) => m.time), course.time]))
    const late = [done.missed && done.missed + (done.missed > 1 ? ' rings' : ' ring') + ' missed', done.off && 'off the target'].filter(Boolean)
    return headline({ art, big: clock(done.time), unit: '', badge: won, note: (late.length ? late.join(', ') + ', ' + clock(done.flown) + ' flown' : 'Clean run') + ' · ' + (best.fresh ? (best.last ? 'your best, was ' + clock(best.last) : 'your first time') : 'best ' + clock(best.best)) }) + splits(course, landing)
  }
  if (course) {
    const total = course.total(landing),
      best = record('race.' + course.def.name, total)
    return headline({ art, big: fmt(total), unit: 'points', badge: best.fresh && best.last ? 'New best' : '', note: course.made + ' of ' + course.gates.length + ' rings · best ' + fmt(best.best) }) + splits(course, landing)
  }
  if (!safe || !landing) return ''
  const { points, miss, ring } = landing,
    best = record('points', 0).best
  if (points) record('target.' + run.start.name, points)
  return headline({
    art,
    big: points,
    unit: 'points',
    badge: ring === 0 ? 'Bullseye' : points >= best ? 'Your best' : '',
    note: miss.toFixed(1) + ' m from the middle' + (ring ? '. ' + rings[ring - 1][1] + ' points inside ' + rings[ring - 1][0] + ' m' : ''),
  })
}
// A fall can end without changing screens. Update both actions at the
// final physics tick as well as when returning from pause or replay.
function recoveryControls() {
  const show = mode === 'play' && impact?.finished && !run.b
  $('after').hidden = !show
  $('results').hidden = !show
  $('stand').hidden = !show || !restingPlace()
}
// Where he could stand up after a crash, or null: next to where he lies, or
// not at all in the water and on a wall.
function restingPlace() {
  if (!impact || impact.water) return null
  const { x, y, z } = impact.center
  if (world.within(x, y, z)) return { x, z, y }
  return recoverySpot(impact.land, blocked, resort.level, x, y, z)
}
function standAgain() {
  if (!impact?.finished || run.b) return
  const at = restingPlace()
  if (!at) return
  impact.dispose()
  impact = course = null
  tape.reset()
  mist.visible = false
  if (run.bike) {
    bikeRig.reset()
    resort.cycling.lane(false)
  }
  run.standUp(at)
  walkOn()
}
// On his own two feet from here on, wherever he is.
function walkOn() {
  if (run.mode === 'landed') run.explore()
  party.stop()
  eyeLevel = run.y
  look.reset()
  currentHelp = ''
  resume()
}
function rideResults() {
  const b = run.bike
  const trail = b.route >= 0 ? levels('bike')[b.route] : null
  const canStand = restingPlace()
  const actions = []
  if (canStand) actions.push(['Get back on', () => { standAgain(); bikeSwitch() }, 'mtbIcon'])
  actions.push([run.start.bike != null ? 'Ride again' : 'Restart outing', () => place(), 'reset', 'Current ride'])
  if (canStand) actions.push(['Get up', standAgain, 'boot', 'Current ride'])
  actions.push(['Other trails', () => select('bike'), 'gridIcon', 'Mountain'], ['Main menu', home, 'house', 'Mountain'])
  dialog('result', trail?.name || 'Freeride', run.reason, tiles([
    ['Ride time', clock(b.time)], ['Jumps', b.jumps], ['Trick score', fmt(b.score)],
    ['Descent', fmt(Math.max(0, b.startY - b.y)) + ' m'],
  ]), actions)
}
function result() {
  if (run.bike) return rideResults()
  const safe = run.mode === 'landed',
    missed = course && safe && !course.clean
  // A race shows its time large already.
  const data = [...(safe && course?.timed ? [] : [['Flight time', clock(run.f.time)]]), ['Distance', run.distance > 9950 ? (run.distance / 1000).toFixed(1) + ' km' : fmt(run.distance) + ' m'], ['Top speed', fmt(run.max) + ' km/h']]
  if (run.bestClimb >= 1) data.push(['Biggest climb', '+' + fmt(run.bestClimb) + ' m'])
  if (safe && !run.landing.points && run.index >= 0) data.push(['Best distance', fmt(record('best.' + run.index, 0).best) + ' m'])
  if (run.f.tricks) data.push(['Tricks', run.f.tricks + (run.f.bestChain > 1 ? ', ' + run.f.bestChain + ' in a row' : '')])
  if (run.threaded.length && !course) data.push(['Arches', run.threaded.length + ' of ' + arches])
  const actions = [[course ? 'Run it again' : 'Fly again', () => (course ? race(courses.indexOf(course.def), course.timed) : place()), 'reset']]
  if (safe) actions.push(['Walk around', () => ((course = null), walkOn()), 'boot', 'This run'])
  else if (restingPlace()) actions.push(['Get up', standAgain, 'boot', 'This run'])
  if (tape.duration > 0) actions.push(['Replay', startReplay, 'film', 'This run'])
  if (impact)
    actions.push([
      'Look around',
      () => {
        settled = Infinity
        screen('play')
        last = performance.now()
      },
      'camera', 'This run',
    ])
  actions.push([course ? 'Other runs' : 'Places', () => select(course ? (course.timed ? 'clock' : 'rings') : undefined), 'gridIcon', 'Next destination'])
  actions.push(['Main menu', home, 'house', 'Next destination'])
  dialog(
    'result',
    course ? course.def.name + (course.timed ? ' · Time trial' : ' · Checkpoints') : run.start.name,
    safe ? (course && !missed ? (course.timed ? 'Finished' : 'Clean run') : run.reason) : course?.timed ? 'Did not finish' : run.reason,
    report(safe) + '<h3>Flight stats</h3>' + tiles(data),
    actions,
  )
  updateResultCue()
  if (!safe) return
  countUp($('details').querySelector('.big strong'))
}
// Only show the paging shortcut when the scorecard is longer than its pane.
// Actions stay put while the player scrolls, including after a rotation.
function updateResultCue() {
  if (mode !== 'result') return
  const details = $('details')
  $('moreStats').hidden = details.scrollTop + details.clientHeight >= details.scrollHeight - 2
}
// Large numbers run up to what they are. A finger on the page ends it.
function countUp(el) {
  const text = el?.textContent ?? '',
    end = Number(text.replace(/,/g, ''))
  if (!end || held || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const from = performance.now(),
    step = (now) => {
      if (!el.isConnected) return
      const k = Math.min(1, (now - from) / 900)
      el.textContent = k < 1 ? fmt(end * (1 - (1 - k) ** 3)) : text
      if (k < 1) requestAnimationFrame(step)
    }
  requestAnimationFrame(step)
}
function releaseJump(id, cancelled = false) {
  const power = jumpStroke.power
  if (jumpStroke.end(id, cancelled) && mode === 'play' && run.mode === 'walk' && !impact) action(power)
}
function action(power = 0) {
  if (mode === 'play' && run.b && !impact) return
  if (mode === 'home') {
    $('enter')?.click()
    return
  }
  if (mode === 'result') {
    place()
    return
  }
  if (mode !== 'play') return
  if (impact) {
    if (run.bike && impact.finished && restingPlace()) {
      standAgain()
      bikeSwitch()
    } else if (run.b) impact.time > 0.7 && upAgain()
    else place()
    return
  }
  if (run.mode === 'bike') {
    jumpStroke.start(run.bike, 'button')
    jumpStroke.end('button')
    return
  }
  if (run.mode === 'hop') {
    // Jump, then flip, then dive, all on one button. Over level ground the
    // third tap is another flip if there is time for one.
    const { flips, spin } = run.leap
    if (flips && (run.ready || run.clearance > 3)) dive()
    else if (!spin && run.flip(...pushing())) sound.event('flip')
  } else if (run.jump(power)) {
    sound.event('hop', 0.7 + run.speed * 0.05)
  } else if (run.mode === 'air') dive()
}
// Arms out: into the wind, or flat on the chest. In the air, the canopy.
function dive() {
  if (mode !== 'play' || impact) return
  if (run.mode === 'chair') return leaveChair()
  if (run.mode === 'board' ? !run.spreadWings() : !run.action()) return
  // Preserve the held stick and the free-look angles during the leap.
  if (!run.f.opening) {
    tape.reset(elapsed)
    tape.record(run, true)
  }
  if (run.f.opening) resetTilt()
  sound.event(run.f.opening ? 'deploy' : 'jump')
}
function roll() {
  if (mode === 'play' && !impact && run.roll() && run.mode === 'tumble') sound.event('roll')
}
// Whatever is within reach: a gondola to board, its door, the next station.
// One button, one key. `use` is what it would do now, or null.
let use = null
function reach() {
  // A dismount, closed door or takeoff may precede the next HUD refresh.
  if (mode !== 'play' || impact || !use) return
  const current = within()
  if (current?.label === use.label) current.act()
}
// Behind a curtain, for steps that move him or the clock at once. While it
// falls the game stands still in a screen of its own: a crash that has just
// come to rest or a landing that is over would open the results otherwise, and
// he would never get where he asked to go. The last one asked for counts.
let asked = 0
function curtain(act) {
  use = null
  const veil = $('veil'),
    mine = ++asked
  screen('between')
  // The last picture stays up until it is dark.
  frozen = true
  veil.classList.add('drawn')
  sound.update(0, 0, false, 0)
  setTimeout(() => {
    if (mine !== asked) return
    screen('play')
    const open = () => {
      if (mine !== asked) return
      frozen = false
      look.reset()
      currentHelp = ''
      last = performance.now()
      veil.classList.remove('drawn')
    }
    try {
      act()
    } finally {
      // Nobody should see him change: the snow gear is fetched behind the curtain.
      if (run.snowy && !pilot.dressed && !held) {
        frozen = true
        Promise.race([snowGear(), new Promise((r) => setTimeout(r, 3500))]).then(open)
      } else open()
    }
  }, held ? 0 : 420)
}
function boardCabin(car) {
  resort.cabins.take(car.i)
  run.board(car)
  // Look out of the front window, whichever way he came in.
  run.yaw = run.rig = Math.PI - car.yaw
  head = true
  look.reset()
  currentHelp = ''
  sound.event('step')
}
// Into the bindings and out of them again.
function strap() {
  if (run.mode === 'board' ? !run.stepOff() : !run.strapIn()) return
  sound.event(run.gear === 'ski' ? 'clip' : 'strap')
  kit.reset()
  freshTour()
  currentHelp = ''
}
// What he has chosen for the snow and the sky: it is remembered.
const choose = {
  gear(kind) {
    save('gear', kind)
    run.gear = kind
    // Changed on the spot, if he stands on one of them.
    if (run.mode === 'board' && run.b.gear !== kind) {
      run.b.gear = kind
      sound.event(run.gear === 'ski' ? 'clip' : 'strap')
      kit.reset()
    }
  },
  time(kind) {
    save('time', kind)
    if (kind === daylight.kind) return
    daylight.set(kind)
    mirror.invalidate()
    adapted = 0
  },
  // Groomed as every morning, a foot of new snow, or hard and fast.
  snow(kind) {
    save('snow', kind)
    air.fresh.value = { powder: 1, hard: -1 }[kind] ?? 0
    run.ride.glide = kind === 'hard' ? 0.8 : 1
    run.ride.grip = kind === 'hard' ? 0.8 : 1
  },
  safe(on) {
    save('safe', on ? 1 : 0)
    run.ride.safe = on
  },
}
let planted = null
// Hit the actual rider, including while leaning, zoomed or orbiting.
// Use CSS pixels, and project only on contact, never every frame.
function onRider(e) {
  if (impact || (!run.bike && (!pilot.root.visible || run.b.air || run.b.rail))) return false
  const { left, top, width, height } = canvas.getBoundingClientRect()
  const project = joint => {
    const point = (joint.isVector3 ? joint : joint.getWorldPosition(new T.Vector3())).project(camera)
    point.x = left + width * (1 + point.x) / 2
    point.y = top + height * (1 - point.y) / 2
    return point
  }
  const { Helmet, Pelvis, BootL, BootR } = pilot.joints
  const rider = h => project(new T.Vector3(run.x, run.bike.y + h, run.z))
  const head = run.bike ? rider(1.56) : project(Helmet), hips = run.bike ? rider(.9) : project(Pelvis)
  const feet = run.bike ? rider(.25) : project(BootL).lerp(project(BootR), 0.5)
  if (Math.abs(hips.z) > 1) return false
  const radius = Math.max(run.bike ? 38 : 22, 0.26 * head.distanceTo(feet))
  const hits = (a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, x = e.clientX - a.x, y = e.clientY - a.y
    const t = clamp((x * dx + y * dy) / Math.max(1, dx * dx + dy * dy))
    return Math.hypot(x - t * dx, y - t * dy) <= radius
  }
  return hits(head, hips) || hits(hips, feet)
}
function tapSnow(e) {
  const previous = riderTap
  riderTap = null
  if (run.bike) {
    if (mouse.rider !== run.bike || impact) return
    if (previous?.owner === run.bike && e.timeStamp - previous.time <= 360 &&
        Math.hypot(previous.x - e.clientX, previous.y - e.clientY) < 60) autoRide()
    else riderTap = { owner: run.bike, time: e.timeStamp, x: e.clientX, y: e.clientY }
    return
  }
  if (mouse.rider === run.b && !impact && !run.b.air && !run.b.rail) {
    if (previous?.owner === run.b && e.timeStamp - previous.time <= 355 &&
        Math.hypot(previous.x - e.clientX, previous.y - e.clientY) <= 48) {
      const result = toggleCarve(run.sole, park?.superpipe, pushing()[1])
      const text = result === 'slow' ? 'Go above 32 km/h to auto-carve' : result === 'pipe' ? 'Auto-carve off in the Superpipe' : ''
      carveNotice = text ? { text, until: elapsed + 1.5 } : null
      if (result === 'on' || result === 'off') sound.pulse(0.12, 0.15, result === 'on' ? 660 : 440)
      if (result !== 'slow') return
    } else {
      riderTap = { owner: run.b, time: e.timeStamp, x: e.clientX, y: e.clientY }
      if (run.speed >= carveSpeed || run.b.autoCarve) return
    }
  }
  shove()
}
// A single tap at low speed pushes with the back foot or poles.
function shove() {
  if (run.mode === 'board' && !impact && run.ride.push(run.b)) sound.event('shove', 0.5)
}
// The next chair takes him, whatever he has on his feet.
function takeLift(lift) {
  curtain(() => {
    const { k, wait } = lift.next(elapsed)
    // Nobody wants to stand and wait for it.
    elapsed += wait
    run.sitDown(lift, k)
    slopes.take(lift, k)
    run.rig = run.yaw = Math.atan2(lift.ux, -lift.uz)
    run.carriedUp(elapsed)
    kit.reset()
  })
}
function leaveChair() {
  run.jumpDown()
  slopes.take(null)
  sound.event('step')
  currentHelp = ''
  eyeLevel = run.y
}
// Out of the snow after a fall, right where he lies. On a cliff or in a tree it
// is the nearest snow he can stand on.
function upAgain() {
  const { center, land } = impact,
    { x, z } = world.within(center.x, center.y, center.z) ? center : standing(land, blocked, (a, b, h) => resort.level(a, b, h), center.x, center.z, 60) ?? center
  impact.dispose()
  impact = null
  tape.reset()
  mist.visible = false
  run.getUp(x, z, downhill(land, x, z, 5))
  eyeLevel = run.y
  look.reset()
  kit.reset()
  combo = null
  currentHelp = ''
  screen('play')
}
// Somewhere to strap a board on: snow under the sky, not boards or a rug.
const snowy = () =>
  frostland(run.x, run.z) > 0.5 && !run.start.inside && ice.shade(run.x, run.y, run.z) < 0.1 && resort.level(run.x, run.z, run.y) < world.height(run.x, run.z) + 0.05
function within() {
  if (run.mode === 'bike') return run.speed < 2.5 && !run.bike.air ? {label: 'Walk', act: bikeSwitch} : null
  if (run.mode === 'chair') return { label: 'Skip to the top', act: () => curtain(() => {
    for (let i = 0; i < 4000 && !run.carriedUp(elapsed); i++) elapsed += 0.25
    leaveChair()
  }) }
  if (run.mode === 'board') {
    if (run.b.air || run.b.rail) return null
    const lift = run.speed < 7 && slopes.lift(run.x, run.z)
    if (lift) return { label: 'Ride the lift', act: () => takeLift(lift) }
    return run.b.stood > 0.5 ? { label: 'Walk', act: strap } : null
  }
  if (run.mode === 'ride') {
    const { car } = run
    if (car.stop >= 0) return car.door > 0.6 ? { label: 'Step out', act: () => run.alightFrom() && left() } : null
    return { label: 'Skip to ' + ahead(car).name, act: () => curtain(() => skipTo(ahead(car))) }
  }
  if (run.mode !== 'walk') return null
  const door = resort?.homes.door(run.x, run.y, run.z)
  if (door) return { label: door.want ? 'Close door' : 'Open door', act: () => swing(door) }
  const lift = slopes.lift(run.x, run.z)
  if (lift) return { label: 'Ride the lift', act: () => takeLift(lift) }
  const stop = resort?.stop(run.x, run.z)
  if (!stop) return snowy() ? { label: run.gear === 'ski' ? 'Skis on' : 'Strap in', act: strap }
    : !course && indoors < .5 && run.immersion() <= .22 ? { label: 'Bike', act: bikeSwitch } : null
  const [u] = resort.sideOf(stop.k, run.x, run.z),
    up = stop.k === 2 ? true : stop.k === 0 ? false : u > 0
  return {
    label: 'Ride ' + (up ? 'up' : 'down'),
    act: () =>
      curtain(() => {
        const car = resort.cabins.next(stop.k, stop.k === 1 ? up : undefined)
        if (car) boardCabin(car)
      }),
  }
}
function swing(door) {
  const way = resort.homes.use(door, run.x, run.z)
  if (way) {
    const yaw = earYaw(), dx = door.at[0] - run.x, dz = door.at[1] - run.z
    const pan = (dx * Math.cos(yaw) + dz * Math.sin(yaw)) / Math.max(1, Math.hypot(dx, dz))
    sound.event(way > 0 ? 'open' : 'shut', 1, pan * 0.72)
  }
}
// A short tap on the picture opens the door under the finger.
function tapDoor(e) {
  if (mode !== 'play' || impact || !run.onFoot || !resort) return
  const box = canvas.getBoundingClientRect(),
    door = resort.homes.tapped(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2, camera, run.x, run.y, run.z)
  if (door) swing(door)
}
// The next platform a cabin comes to, and how long until its doors are open.
const hallNames = ['the top', 'the middle station', 'the valley']
let coming = null
function ahead(car) {
  if (coming?.i !== car.i || elapsed > coming.at - 1) {
    const c = {}
    let t = elapsed
    do resort.lift.cabin(car.i, (t += 0.5), c)
    while ((c.stop < 0 || c.door < 1) && t < elapsed + 1500)
    coming = { i: car.i, at: t, name: hallNames[c.stop] }
  }
  return coming
}
function skipTo(stop) {
  elapsed = stop.at
  resort.move(elapsed)
  run.carried(0, 0, 0)
}
function left() {
  resort.cabins.take(-1)
  head = false
  look.reset()
  currentHelp = ''
  sound.event('step')
}
function switchCam() {
  if (impact) return
  head = !head
}
function pollPad(dt) {
  let active = null
  try {
    active = navigator.getGamepads?.().find((p) => p?.connected && p.axes.length >= 4)
  } catch {
    /* A gamepad may be disabled by the embedding page. */
  }
  padState.read(active, mode === 'play' && run.mode === 'board')
  if (!active) {
    if (jumpStroke.id === 'pad') jumpStroke.clear()
    return
  }
  const p = padState
  if (hudLayout.editing) {
    if (p.pressed(1) || p.pressed(9)) hudLayout.cancel()
    return
  }
  if (mode === 'play' || mode === 'replay') {
    const dx = 3.65 * dt * p.rx,
      dy = 3.25 * dt * p.ry
    if (mode === 'replay') {
      if (dx || dy) player.rotate(dx, dy)
      if (p.pressed(0)) player.key('Space')
      if (p.pressed(3)) player.key('KeyC')
      if (p.pressed(1) || p.pressed(9)) closeReplay()
      return
    }
    if (!rear.amount && (!run.bike || !bikeControls.usingStick(p)) && (run.mode !== 'board' || (!p.bumper && !handControl.pad && !(p.mask & 4) && !grindStick))) look.drag(dx, dy)
    if (p.pressed(11)) look.center()
    if (p.pressed(0)) {
      if ((run.mode === 'walk' || run.mode === 'bike') && !impact) jumpStroke.start(run.bike, 'pad')
      else action()
    } else if (!(p.mask & 1) && jumpStroke.id === 'pad') releaseJump('pad')
    if (run.mode === 'bike' && !impact) {
      if (p.pressed(1)) bikeSwitch()
      if (p.pressed(12)) autoRide()
      if (p.pressed(9)) pause()
      if (p.pressed(3)) switchCam()
      return
    }
    if (p.pressed(1)) run.mode === 'board' ? strap() : roll()
    // In the wings the triggers lay him over.
    if (p.pressed(7) && run.mode !== 'air') dive()
    if (p.pressed(2)) reach()
    if (p.pressed(9)) pause()
    if (p.pressed(3)) switchCam()
  } else {
    if (!p.down) return
    const buttons = Array.from(
      document.querySelectorAll(mode === 'home' ? '#home button,.tools button' : mode === 'map' ? '#map button' : mode === 'select' ? '#levels button' : '#overlay button, #overlay .fader'),
    ).filter((b) => !b.disabled && !b.hidden && b.offsetHeight)
    const volume = document.activeElement
    if (volume?.matches('.fader') && (p.pressed(14) || p.pressed(15))) {
      volume.stepUp(p.pressed(14) ? -5 : 5)
      volume.dispatchEvent(new Event('input', { bubbles: true }))
      return
    }
    if (p.pressed(12) || p.pressed(13) || p.pressed(14) || p.pressed(15)) {
      const delta = p.pressed(12) || p.pressed(14) ? -1 : 1
      const i = buttons.indexOf(document.activeElement)
      buttons[i < 0 ? 0 : (i + delta + buttons.length) % buttons.length]?.focus()
    }
    if (p.pressed(1) || p.pressed(9)) back()
    if (p.pressed(0)) {
      if (buttons.includes(document.activeElement)) document.activeElement.click()
      else if (mode === 'pause') resume()
      else if (mode === 'settings') buttons.find((b) => b.id !== 'back')?.click()
      else if (mode === 'select') document.querySelector('#shelf [data-level]')?.click()
      else action()
    }
  }
}
// The OS can cancel a touch before its pointerdown reaches the game.
function captureHudPointer(e) {
  if (e.button || mode !== 'play' || impact) return false
  try {
    e.currentTarget.setPointerCapture(e.pointerId)
    return true
  } catch {
    return false
  }
}
function releasedOver(e, button) {
  const b = button.getBoundingClientRect()
  return e.clientX >= b.left && e.clientX < b.right && e.clientY >= b.top && e.clientY < b.bottom
}
// Keep the guide away from the steering hand. Its elements never capture
// input. A quick flick finishes before the delayed guide becomes visible.
function trickWheel(choice) {
  const wheel = $('trickWheel')
  if (!wheel.childElementCount) {
    for (const [index, name] of swipes.entries()) {
      const label = document.createElement('span')
      label.textContent = name
      const a = Math.PI * index / 4
      label.style.left = 50 + Math.cos(a) * 37 + '%'
      label.style.top = 50 - Math.sin(a) * 40 + '%'
      wheel.append(label)
    }
    wheel.insertAdjacentHTML('beforeend', icon('mtbIcon'))
  }
  wheel.hidden = false
  if (wheel.dataset.choice === choice) return
  wheel.dataset.choice = choice
  for (const label of wheel.querySelectorAll('span')) label.classList.toggle('selected', label.textContent === choice)
}

function controls() {
  keepScale()
  stage.classList.toggle('touchDevice', touch)
  stage.classList.toggle('compact', canvas.clientWidth < 530)
  $('restart').onclick = () => {
    if (mode === 'play') place()
  }
  $('launch').onclick = launchClick
  $('prevStep').onclick = back
  $('results').onclick = () => impact?.finished && result()
  $('moreStats').onclick = () => {
    const details = $('details')
    details.scrollBy({ top: details.clientHeight * .82, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }
  $('details').addEventListener('scroll', updateResultCue, { passive: true })
  new ResizeObserver(updateResultCue).observe($('details'))
  $('leave').onclick = back
  $('stand').onclick = standAgain
  $('openMap').onclick = () => menuMap(false)
  $('openModel').onclick = () => menuMap(true)
  $('closeMap').onclick = closeMap
  $('mapHud').onclick = () => {
    seekOnMap(false)
    showMapStyle(false)
    atlasSize(nextHud[$('map').dataset.hud])
  }
  $('mapModes').querySelectorAll('button').forEach(b => b.onclick = () => atlasLayer(b.dataset.atlas))
  // Towards the pin, if there is one.
  const closer = (k) => {
    if (model.display) return model.zoom(k)
    chart.explored = true
    if (pinned?.x != null) chart.go(pinned.x, pinned.z, chart.span * k, 0.14)
    else chart.go(...chart.worldOf(chart.el.clientWidth / 2, chart.el.clientHeight / 2), chart.span * k)
  }
  $('lean').onclick = () => chart.lean(chart.goal ? chart.goal.tilt < 0.2 : undefined)
  $('mapLook').onclick = () => showMapStyle($('mapStyle').hidden)
  $('findMe').onclick = () => {
    if (model.display) {
      model.turn = run.yaw
      model.elevation = .64
      const inside = world.within(run.x, run.y, run.z)
      if (inside) model.elevation = .82
      return model.focus(run.x, run.z, run.y, Math.min(inside ? 9 : 26, model.range))
    }
    seekOnMap(false)
    chosen(null)
    if (run.b && $('map').dataset.layer === 'base') atlasLayer('trails')
    chart.here.off = false
    chart.explored = false
    chart.go(run.x, run.z, Math.min(chart.span, 930))
  }
  $('mapFind').onclick = () => seekOnMap(true)
  $('clearMapCard').onclick = () => chosen(null)
  $('mapListClose').onclick = () => seekOnMap(false)
  cornerSize(CornerMap.initialSize(preference('corner', 'small')), false)
  // The second thumb may never fire a click while the first steers. Commit
  // on release over the same button. A cancelled press has no effect.
  const cornerButton = $('cornerMode')
  const cycleCorner = () => cornerSize(nextHud[$('corner').dataset.hud])
  cornerButton.onpointerdown = captureHudPointer
  cornerButton.onpointerup = e => {
    if (cornerButton.hasPointerCapture(e.pointerId) && releasedOver(e, cornerButton)) cycleCorner()
  }
  cornerButton.onclick = e => { if (!e.detail) cycleCorner() }
  $('cornerOpen').onclick = () => openMap()
  $('swap').onclick = () => run.bike ? autoRide() : choose.gear(run.gear === 'ski' ? 'board' : 'ski')
  // A tap on the needle puts north up again. Dragged, it turns the map.
  let needle = null
  $('compass').onpointerdown = (e) => {
    needle = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 }
    $('compass').setPointerCapture(e.pointerId)
  }
  $('compass').onpointermove = (e) => {
    if (e.pointerId !== needle?.id) return
    const dx = e.clientX - needle.x,
      dy = e.clientY - needle.y
    needle.far += Math.hypot(dx, dy)
    if (needle.far > 6) model.display ? model.rotate(dx, dy) : chart.spin(dx, -dy)
    Object.assign(needle, { x: e.clientX, y: e.clientY })
  }
  $('compass').onpointerup = $('compass').onpointercancel = () => {
    if (needle && needle.far <= 6) model.display ? model.rotate(model.turn / .008, 0) : chart.north()
    needle = null
  }
  $('nearer').onclick = () => closer(0.5)
  $('farther').onclick = () => closer(2)
  $('settings').onclick = settings
  $('mute').onclick = () => hush(true)
  syncSound()
  $('back').onclick = back
  $('menu').onclick = pause
  const glance = $('lookBack')
  glance.onpointerdown = e => {
    if (rearPointer || !captureHudPointer(e)) return
    e.preventDefault()
    rearPointer = { id: e.pointerId, start: e.timeStamp, touch: e.pointerType === 'touch' }
    rearHintUntil = 0
  }
  const endGlance = e => {
    if (e.pointerId !== rearPointer?.id) return
    if (e.type === 'pointerup' && e.timeStamp - rearPointer.start < 200 && rear.amount < 1 && releasedOver(e, glance))
      rearHintUntil = elapsed + 1.8
    rearPointer = null
  }
  glance.onlostpointercapture = endGlance
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, endGlance, true)
  // The focused button can also be held with Enter or Space, without jumping.
  glance.onkeydown = e => {
    if (e.code !== 'Enter' && e.code !== 'Space') return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) rearKey = e.code
  }
  glance.onkeyup = glance.onblur = e => {
    if (e.type === 'blur' || e.code === rearKey) rearKey = null
  }
  addEventListener('keydown', (e) => {
    if (hudLayout.editing) {
      if (e.code === 'Escape') {
        e.preventDefault()
        hudLayout.cancel()
      }
      return
    }
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
    const k = e.code
    // Letter shortcuts and the space bar belong to the location search
    // while it has focus. A typed P must never unpause a downhill run.
    if (e.target === $('mapSearch')) {
      if (k === 'Escape') {
        e.preventDefault()
        seekOnMap(false)
      }
      return
    }
    if (k === 'KeyU') {
      hush(true)
      return
    }
    if (e.target.matches?.('.fader') && k !== 'Escape' && k !== 'KeyP') return
    if (k === 'F3') {
      e.preventDefault()
      togglePerf()
      return
    }
    if (k === 'Tab') return
    if (mode === 'replay') {
      if (k === 'Space' || k.startsWith('Arrow') || k === 'Home' || k === 'End') e.preventDefault()
      player.key(k)
      return
    }
    if (k === 'KeyV' && ['result', 'pause'].includes(mode)) {
      startReplay()
      return
    }
    if (e.target.tagName === 'BUTTON' && k === 'Enter') return
    if (k === 'Space' && e.target.tagName === 'BUTTON' && mode !== 'play') return
    if (k === 'Space' || k.startsWith('Arrow')) e.preventDefault()
    if (k === 'Escape' || k === 'KeyP') {
      mode === 'play' ? pause() : back()
      return
    }
    if (k === 'KeyR' && ['play', 'result', 'pause'].includes(mode)) {
      place()
      return
    }
    if (mode === 'home' && k.startsWith('Arrow')) {
      const buttons = Array.from(document.querySelectorAll('#home button, .tools button')).filter(b => !b.disabled && b.offsetHeight)
      const i = buttons.indexOf(document.activeElement)
      const by = k === 'ArrowLeft' || k === 'ArrowUp' ? -1 : 1
      buttons[i < 0 ? 0 : (i + by + buttons.length) % buttons.length]?.focus()
      return
    }
    if (k === 'KeyM' && ['play', 'home', 'pause', 'map'].includes(mode)) {
      mode === 'map' ? closeMap() : mode === 'home' ? menuMap(false) : openMap()
      return
    }
    if (mode === 'map') return
    if (k === 'KeyF' && mode === 'play') look.center()
    if (k === 'KeyC' && mode === 'play') switchCam()
    if (k === 'KeyV') return bikeSwitch()
    if (mode === 'play' && run.mode === 'bike' && !impact) {
      if (k === 'KeyZ' && !e.repeat) return autoRide()
      if ((k.startsWith('Arrow') || k.startsWith('Shift')) && !e.repeat) {
        keys.add(k)
        return bikeControls.keyboard(press)
      }
      if (k === 'Space') return jumpStroke.start(run.bike, k)
      if (k === 'KeyE' || k === 'KeyQ') return keys.add(k)
    }
    if (k === 'KeyE') reach()
    if (k === 'KeyB' && mode === 'play' && !impact && (run.mode === 'board' || (run.mode === 'walk' && snowy()))) strap()
    if (k === 'KeyX') dive()
    if (k === 'KeyF' && mode === 'play') shove()
    if (k === 'KeyZ' && mode === 'play' && run.mode === 'board' && !impact)
      run.b.revertRequest = Math.sign(pushing()[0]) || run.b.last
    if (k === 'KeyQ') roll()
    if (k === 'Space' && mode === 'play' && run.mode === 'walk' && !impact)
      return jumpStroke.start(null, k)
    if ((k === 'Space' || k === 'Enter') && !(k === 'Space' && mode === 'play' && run.mode === 'board' && !impact)) {
      action()
      return
    }
    if (mode === 'play' && run.mode === 'board' && !impact) {
      const b = run.b
      // At a low frame rate both key events can arrive before the next
      // step. Buffer the press exactly as on a phone. Arrows selecting a
      // grab must never leak into the rotation.
      const hand = handControl.arrows || e.shiftKey || padState.bumper || keys.has('KeyG')
      if (k === 'KeyA' || (k === 'ArrowLeft' && !hand)) bufferTurn(b, -1, 0, keys.has('Space'))
      if (k === 'KeyD' || (k === 'ArrowRight' && !hand)) bufferTurn(b, 1, 0, keys.has('Space'))
    }
    keys.add(k)
  })
  addEventListener('keyup', (e) => {
    if (e.code === 'Space' && jumpStroke.id === e.code) return releaseJump(e.code)
    if (mode === 'play' && run.bike && keys.has(e.code) && e.code.startsWith('Shift')) {
      keys.delete(e.code)
      return bikeControls.keyboard(press)
    }
    if (!keys.delete(e.code) || mode !== 'play' || run.mode !== 'board' || impact) return
    const b = run.b
    if (e.code === 'Space' && !b.load && !b.launch && !b.revert && !b.twoHands &&
        (!b.air || (!b.popped && b.air < 0.17))) b.load = 0.035
    if (['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'].includes(e.code)) b.tapSide = 0
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  addEventListener('pagehide', clear)
  addEventListener('blur', () => {
    clear()
    if (!document.fullscreenElement) pause()
  })
  window.addEventListener('contextmenu', (e) => e.preventDefault())
  const pad = $('stick'), pop = $('jump')
  // Nothing right at the middle, and no jump where it begins.
  const rest = (v, quiet) => (Math.abs(v) < quiet ? 0 : (Math.sign(v) * (Math.abs(v) - quiet)) / (1 - quiet))
  function move(e) {
    const box = stick.box
    // The input still reaches full strength just before the edge. The
    // knob follows the finger all the way to the rim, even in the dead zone.
    const radius = box.width * 0.43
    const dx = e.clientX - box.left - box.width / 2, dy = e.clientY - box.top - box.height / 2
    const distance = Math.hypot(dx, dy)
    if (mode === 'play' && run.mode === 'board' && !impact) {
      ;[sx, sy] = snowStick(dx / radius, -dy / radius)
      const b = run.b
      if (b.autoCarve) carveInput(b, sy, false)
      if (b.rail || b.launch || b.revert || b.airTurn) touchCircle.reset()
      else b.revertRequest ||= touchCircle.sample(sx, sy, e.timeStamp / 1000)
      bufferTurn(b, sx, sy, jumpStroke.release || jumpStroke.active)
      if (b.rail) railSweep(b, sx, sy)
    } else {
      const range = Math.max(distance, radius)
      sx = rest(dx / range, 0.08)
      sy = -rest(dy / range, 0.07)
    }
    const limit = Math.max(1, distance / (box.width / 2)) * (Number(pad.style.scale) || 1)
    knobX = dx / limit
    knobY = dy / limit
    if (!knobPending) {
      knobPending = true
      requestAnimationFrame(paintKnob)
    }
  }
  pad.onpointerdown = (e) => {
    if (e.button || mode !== 'play') return
    // Ignore a second thumb, but allow a fresh press to reclaim the pad
    // if the browser silently dropped the old capture.
    if (stick && stick.id !== e.pointerId && pad.hasPointerCapture(stick.id)) return
    if (stick) centerStick()
    try {
      pad.setPointerCapture(e.pointerId)
    } catch {
      // Already cancelled before the browser delivered pointerdown.
      return
    }
    run.b?.circle.reset()
    touchCircle.reset()
    stick = { id: e.pointerId, box: pad.getBoundingClientRect(), touch: e.pointerType === 'touch' }
    move(e)
  }
  pad.onpointermove = (e) => {
    if (e.pointerId !== stick?.id) return
    if (e.pointerType === 'mouse' && !e.buttons) return centerStick()
    const samples = e.getCoalescedEvents?.()
    if (samples?.length) for (const sample of samples) move(sample)
    else move(e)
  }
  // A lift can arrive outside the pad without a lostpointercapture event.
  // Only the finger driving the stick should release it.
  function releaseStick(e) {
    if (e.pointerId === stick?.id) centerStick()
  }
  addEventListener('pointerup', releaseStick, true)
  addEventListener('pointercancel', releaseStick, true)
  pad.onlostpointercapture = releaseStick
  // A system gesture may end the original touches without pointer events.
  // Touch targets stay where the fingers first landed, even after a drag.
  function checkTouches(e) {
    const touches = Array.from(e.touches)
    if (stick?.touch && !touches.some(t => pad.contains(t.target))) centerStick()
    if (tiltDrag.touch && !touches.some(t => tiltPad.contains(t.target))) resetTilt()
    if (rearPointer?.touch && !touches.some(t => glance.contains(t.target))) rearPointer = null
    if (typeof jumpStroke.id === 'number' && !touches.some(t => pop.contains(t.target)))
      releaseJump(jumpStroke.id, true)
  }
  for (const type of ['touchend', 'touchcancel'])
    addEventListener(type, checkTouches, { capture: true, passive: true })
  // A second finger never becomes a click while a thumb is on the stick, so
  // these answer the touch itself. Clicks without a pointer are key presses.
  for (const [id, act] of [
    ['jump', action],
    ['dive', dive],
    ['ride', reach],
  ]) {
    $(id).onpointerdown = (e) => {
      if (e.button) return
      // Only ground controls have a stroke. Flip, dive and deploy respond
      // immediately on contact, even while the steering thumb is down.
      if (id === 'jump' && (run.mode === 'board' || run.mode === 'walk' || run.mode === 'bike') && !impact) {
        if (jumpStroke.id !== null) return
        e.preventDefault()
        try {
          pop.setPointerCapture(e.pointerId)
        } catch {
          // The OS cancelled this touch before dispatch. Never arm a jump.
          return
        }
        if (run.mode === 'board') {
          riderTap = null
          run.b.autoCarve = null
        }
        jumpStroke.start(run.bike ?? run.b, e.pointerId, e.clientX, e.clientY, e.timeStamp)
        return
      }
      act()
    }
    $(id).onclick = (e) => e.detail || act()
  }
  pop.onpointermove = (e) => {
    if (e.pointerId !== jumpStroke.id) return
    // A fast down/up reversal can be batched into one display frame.
    const samples = e.getCoalescedEvents?.()
    for (const p of samples?.length ? samples : [e])
      jumpStroke.move(e.pointerId, p.clientX, p.clientY, p.timeStamp)
    if (jumpStroke.onFoot && jumpStroke.release) releaseJump(e.pointerId)
  }
  const endJump = (e) => {
    if (e.pointerId !== jumpStroke.id) return
    if (e.type === 'pointerup') pop.onpointermove(e)
    releaseJump(e.pointerId, e.type !== 'pointerup')
  }
  pop.onlostpointercapture = endJump
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, endJump, true)
  // Measure the unpressed button once. Steering, jumping and each trick
  // keep their own pointer, even when a drag leaves the button.
  for (const [button, swipe] of [[$('grind'), grindSwipe], [$('stunt'), grabSwipe]]) {
    const finger = () => swipe.grind ? grindTouch : stuntTouch
    button.onpointerdown = e => {
      if (finger() !== null || (swipe.grind && run.mode !== 'board' && run.mode !== 'bike') || !captureHudPointer(e)) return
      e.preventDefault()
      if (swipe.grind) grindTouch = e.pointerId
      else stuntTouch = e.pointerId
      if (run.mode === 'bike') {
        bikeControls.start(swipe.grind, e, button.getBoundingClientRect().width)
        if (!swipe.grind) trickWheel('')
      }
      if (run.mode === 'board') swipe.start(run.b, e.clientX, e.clientY, button.getBoundingClientRect().width)
      button.classList.remove('aimed')
      button.classList.add('held')
    }
    button.onpointermove = e => {
      if (e.pointerId !== finger()) return
      if (run.mode === 'bike') {
        bikeControls.move(swipe.grind, e)
        if (!swipe.grind) trickWheel(bikeControls.selected)
        return
      }
      if (run.mode !== 'board') return
      swipe.move(e.clientX, e.clientY)
    }
    const end = e => {
      if (e.pointerId !== finger()) return
      if (e.type === 'pointerup') button.onpointermove(e)
      if (run.mode === 'bike') {
        bikeControls.end(swipe.grind, e.type !== 'pointerup')
        if (!swipe.grind) $('trickWheel').hidden = true
      }
      else swipe.end(e.type !== 'pointerup')
      if (swipe.grind) grindTouch = null
      else stuntTouch = null
      button.classList.remove('held')
    }
    button.onlostpointercapture = end
    for (const type of ['pointerup', 'pointercancel']) addEventListener(type, end, true)
  }
  tiltPad.onpointerdown = e => {
    if (tiltDrag.id !== null && tiltPad.hasPointerCapture(tiltDrag.id)) return
    if (!captureHudPointer(e)) return
    e.preventDefault()
    tiltDrag.start(e, tiltPad.getBoundingClientRect().width, innerWidth)
    tiltPad.style.removeProperty('--lean')
    tiltPad.classList.add('held')
  }
  tiltPad.onpointermove = e => {
    if (e.pointerId !== tiltDrag.id) return
    if (e.pointerType === 'mouse' && !e.buttons) return resetTilt()
    const before = tiltDrag.value
    tiltDrag.move(e)
    if (before !== tiltDrag.value) tiltPad.style.setProperty('--lean', tiltDrag.value)
  }
  const endTilt = e => {
    if (e.pointerId !== tiltDrag.id) return
    resetTilt(e.type === 'pointerup' ? e : null)
  }
  tiltPad.onlostpointercapture = endTilt
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, endTilt, true)
  let lastTap = 0,
    pressed = 0,
    downX,
    downY,
    tapX,
    tapY
  canvas.onpointerdown = (e) => {
    if (mode !== 'play' && mode !== 'replay') return
    if (
      mode === 'play' &&
      run.mode !== 'board' && !run.bike &&
      e.timeStamp - lastTap < 310 &&
      Math.hypot(e.clientX - tapX, e.clientY - tapY) < 20
    )
      look.center()
    lastTap = pressed = e.timeStamp
    tapX = downX = e.clientX
    tapY = downY = e.clientY
    canvas.setPointerCapture(e.pointerId)
    if (mouse) {
      // A second finger on the picture: pinch.
      riderTap = null
      mouse.dragged = true
      pinch = { id: e.pointerId, x: e.clientX, y: e.clientY, dragged: true }
      return
    }
    const rider = mode === 'play' && (run.mode === 'board' || run.mode === 'bike') && !e.button && onRider(e) ? run.bike ?? run.b : null
    mouse = { id: e.pointerId, x: e.clientX, y: e.clientY, rider }
  }
  canvas.addEventListener('wheel', (e) => mode === 'play' && look.zoom(Math.exp(clamp(e.deltaY, -200, 200) * 0.0012)), { passive: true })
  canvas.onpointermove = (e) => {
    if (pinch && mouse && (e.pointerId === pinch.id || e.pointerId === mouse.id)) {
      const span = () => Math.hypot(pinch.x - mouse.x, pinch.y - mouse.y),
        before = span()
      Object.assign(e.pointerId === pinch.id ? pinch : mouse, { x: e.clientX, y: e.clientY })
      if (mode === 'play' && before > 20) look.zoom(before / Math.max(20, span()))
      return
    }
    if (mouse?.id !== e.pointerId) return
    if (Math.hypot(e.clientX - tapX, e.clientY - tapY) > 7) {
      lastTap = -Infinity
      mouse.dragged = true
      riderTap = null
    }
    const gain = e.pointerType === 'touch' ? 0.008 : 0.005
    const dx = (e.clientX - mouse.x) * gain,
      dy = (e.clientY - mouse.y) * gain
    if (mode === 'replay') player.rotate(dx, dy)
    else if (!rear.amount) look.drag(dx, dy)
    mouse.x = e.clientX
    mouse.y = e.clientY
  }
  canvas.onpointerup = (e) => {
    if (mode !== 'play' || pinch || e.pointerId !== mouse?.id || (mouse.dragged && (run.mode === 'board' || run.bike)) || e.timeStamp - pressed >= 320 ||
        Math.hypot(e.clientX - downX, e.clientY - downY) >= 12) return
    if (run.mode === 'board' || run.mode === 'bike') tapSnow(e)
    else tapDoor(e)
  }
  canvas.onpointercancel = () => {
    riderTap = null
  }
  canvas.onlostpointercapture = (e) => {
    if (e.pointerId === mouse?.id) mouse = pinch
    pinch = null
  }
}
function impactFloor(x, z, y) {
  return Math.max(floor(x, z, y), impact.land.height(x, z), impact.seaAt(x, z))
}
function observeImpact(dt) {
  // Hold at the waterline as the pilot submerges. Looking below an opaque
  // surface would send the ground avoidance camera straight up.
  const point = target.copy(impact.center)
  if (impact.water) point.y = Math.max(impact.sea + 0.28, point.y)
  // Swing to a three-quarter view while the cloth springs back or the
  // basket swings. Ease out to the normal falling camera after separation.
  const strike = impact.strike ?? liftContact.crash
  const close = strike ? 1 - smooth(0.18, 0.82, impact.time) : 0
  // Swing toward the open side of a wall. A glancing hit in particular
  // can otherwise put the observer behind the rock and force a hard cut.
  const wall = impact.wallNormal
  const u = wall ? 1 - Math.exp(-impact.age * 4.1) : smooth(0, strike ? 0.37 : 0.55, impact.age)
  // Hold it wherever he drags it. Nothing pulls it back while he watches.
  look.update(dt, true)
  const across = wall ? wall.x * Math.cos(run.yaw) + wall.z * Math.sin(run.yaw) : 0
  const side = (wall ? across > 0 : strike && strike.nx * Math.cos(run.yaw) + strike.nz * Math.sin(run.yaw) > 0.12) ? -1 : 1
  const yaw = run.yaw + side * ((run.b ? 1.09 : .86) + .43 * close + .24 * smooth(0, 3.2, impact.age)) + look.yaw
  const back = (4.3 + 2.1 * close + Math.min(2.2, impact.speed * 0.046) + Math.max(0, 1 - camera.aspect)) * look.range
  const high = clamp(Math.atan2(2.16 + 0.5 * u, 4.3) - look.pitch, -0.35, 1.5),
    reach = Math.hypot(back, 2.2 * look.range)
  impactEye.set(-Math.sin(yaw) * Math.cos(high) * reach, Math.sin(high) * reach, Math.cos(yaw) * Math.cos(high) * reach)
  if (close) {
    const distance = point.distanceTo(impact.origin)
    point.lerp(impact.origin, u * close * Math.min(0.42, 1.3 / Math.max(0.1, distance)))
  }
  if (liftContact.crash?.fabric && close) {
    const h = liftContact.crash
    point.lerp(snagPoint.set(h.px, h.py, h.pz), .38 * close)
  }
  impactEye.lerpVectors(startEye, impactEye, u).add(point)
  // Keep the observer on the visible side of the cliff on glancing impacts.
  for (let k = 1; k <= 7 && !world.within(point.x, point.y, point.z); k++) {
    const t = k / 7
    const g = impactFloor(mix(point.x, impactEye.x, t), mix(point.z, impactEye.z, t))
    impactEye.y = Math.max(impactEye.y, point.y + (g + 0.28 - point.y) / t)
  }
  digIn(point)
  // Rock hangs in front of the ground on steep faces. The heights know nothing of it.
  const hidden = () => {
    for (let k = 1; k <= 8; k++) if (rockContact(mix(point.x, impactEye.x, k / 8), mix(point.y, impactEye.y, k / 8), mix(point.z, impactEye.z, k / 8))) return true
  }
  if (burrow || roomy[0] || hidden()) {
    // Under the ice, or beside a cliff, there is no going up over it. Look for
    // the side with the most room, and stay there.
    const [x, y, z] = [impactEye.x - point.x, impactEye.y - point.y, impactEye.z - point.z],
      far = Math.hypot(x, y, z),
      ground = (a, b) => impactFloor(a, b, point.y),
      from = (turn, up) => chase(camera, point, Math.atan2(-x, z) + turn, -Math.asin(clamp(y / far, -1, 1)) * up, far, ground, contact)
    if (from(roomy[0], roomy[1]) < 2.6) {
      let best = 0
      for (const up of [1, 0.4, 1.6])
        for (let k = 0; k < 13; k++) {
          const turn = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5,
            r = Math.min(from(turn, up), 4) - 0.05 * k
          if (r > best) (best = r), (roomy = [turn, up])
        }
      from(...roomy)
    }
  } else camera.position.copy(impactEye)
  camera.fov = mix(camera.fov, 58 + 9 * Math.max(0, 1 - camera.aspect), 1 - Math.exp(-4 * dt))
  camera.updateProjectionMatrix()
  camera.lookAt(point)
  camera.updateMatrixWorld()
  if (mist.visible) animateSplash(impact.time - mist.userData.start)
  drawWorld(point, elapsed)
}
const animateSplash = (t) => mist.userData.animate(t)
// A short salute for flying through a hole in the rock.
let cheered = 0
function cheer() {
  cheered = run.threaded.length
  banner(run.threaded.at(-1).label, cheered + ' of ' + arches)
  sound.pulse(0.3, 0.22, 740)
}
function gatePassed(mark) {
  if (!mark) return
  const left = course.gates.length - course.i,
    more = left ? left + ' to go' : 'now the target'
  if (mark.hit) sound.event('gate', 0.7 + mark.points / 300)
  if (course.timed) {
    // Against his best run, ring by ring.
    const then = course.ahead?.[course.marks.indexOf(mark)],
      off = mark.hit && then ? mark.time - then : null
    // The HUD already has a running clock. Flash a gate or a delta, never a second race time.
    const split = off === null ? 'Ring ' + course.i : (off < 0 ? '−' : '+') + Math.abs(off).toFixed(1) + ' s'
    banner(mark.hit ? split : '+' + LATE.ring + ' s', mark.hit ? more : 'ring missed · ' + more)
  } else banner(mark.hit ? '+' + mark.points : 'Missed', more)
}
function banner(title, note) {
  const el = $('thread')
  el.classList.toggle('linked', !!run.b && title.length > 16)
  el.lastElementChild.textContent = note
  el.firstElementChild.textContent = title
  el.classList.remove('show')
  void el.offsetWidth
  el.classList.add('show')
}
const press = (...codes) => (codes.some((k) => keys.has(k)) ? 1 : 0)
// Combine sideways thumb travel with the keys and analog triggers once per physics tick.
const tilting = () => clamp(tiltDrag.sample(1 / 120) + press('KeyE') - press('KeyQ') + padState.tilt, -1, 1)
const pushing = (split = false) => split ? [
  clamp(sx + padState.x + press('KeyD') - press('KeyA'), -1, 1),
  clamp(sy + padState.y + press('KeyW') - press('KeyS'), -1, 1),
] : [
  clamp(sx + padState.x + press('KeyD', 'ArrowRight') - press('KeyA', 'ArrowLeft'), -1, 1),
  clamp(sy + padState.y + press('KeyW', 'ArrowUp') - press('KeyS', 'ArrowDown'), -1, 1),
]
// What he has done since he last stood quietly on the snow: names, points, and
// how long ago the last of it was.
let combo = null
function tally(told) {
  const { b } = run
  if (told === 'air' && b.popped) sound.event('pop', 0.6 + b.crouch)
  if (told === 'off') sound.event('pop', 0.5)
  if (told === 'rail') {
    sound.event('clank')
    kick = 0.25
  }
  if (told === 'land') {
    const hard = b.squash
    sound.event('stomp', 0.35 + hard)
    kick = Math.min(0.7, hard * 0.8)
    if (b.done?.air > 0.35) kit.burst(run, elapsed, clamp(0.3 + hard) * (0.8 + 0.45 * b.deep))
  }
  if (b.parts.length) {
    combo ??= { names: [], points: 0, quiet: 0 }
    for (const p of b.parts) {
      combo.names.push(p.name)
      combo.points += p.points
    }
    b.parts = []
    combo.quiet = 0
  }
  b.done = null
}
function settleTricks() {
  const total = stepCombo(combo, run.b)
  if (total === null) return
  if (total >= 60) {
    tour.points += total
    const best = record('trick', total)
    banner(combo.names.slice(-3).join(' + '), '+' + fmt(total) + (best.fresh && best.last ? ' · your best' : run.b?.sketchy ? ' · sketchy' : ''))
    sound.pulse(0.2, 0.18, 620 + Math.min(500, total * 0.3))
  }
  combo = null
}
// Show the direction that the rider actually received. Passing across a
// spoke should never light it on the button or flash a second trick.
function readSwipe(swipe, b, id) {
  const before = swipe.selected
  const choice = swipe.settled(b)
  if (swipe.active && choice && choice !== before) {
    const [x, y] = choice, button = $(id)
    button.classList.toggle('aimed', !!(x || y))
    button.style.setProperty('--hand-x', x)
    button.style.setProperty('--hand-y', -y)
  }
  return choice
}
function tick(dt) {
  if (impact?.finished && run.b) {
    if ((settled -= dt) <= 0) upAgain()
    return
  }
  if (impact?.finished) {
    if (look.x || look.y || look.range !== 1) settled = Infinity
    if ((settled -= dt) <= 0) result()
    return
  }
  if (impact) {
    impact.advance(dt, (hit) => tape.capture(hit))
    if (run.bike) bikeRig.fallen(dt, pilot, impact)
    if (impact.finished) tape.capture(impact, true)
    if (impact.splash) {
      mist.visible = true
      mist.userData.start = tape.splash.t - tape.contact
      mist.position.set(tape.splash.x, tape.splash.y + 0.035, tape.splash.z)
      sound.event('splash')
    } else if (impact.sound > 1.05 && impact.time > thudAt) {
      sound.event('impact', Math.min(1.4, 0.23 + impact.sound * 0.15))
      thudAt = impact.time + 0.11
    }
    if (look.x || look.y) settled = Infinity
    if (impact.finished) {
      recoveryControls()
      if (run.b) settled = 0.5
      else if (!$('stand').hidden) settled = Math.max(settled, 5)
    }
    // A rider can still be falling over a cliff when the recovery timer
    // expires. Wait for support instead of teleporting to the valley.
    if (run.b && impact.time > 3.2 && (impact.grounded > .15 || impact.water)) upAgain()
    return
  }
  if (jumpStroke.onFoot && run.mode !== 'walk') jumpStroke.clear()
  const sprint = jumpStroke.sprinting
  if (jumpStroke.onFoot && !sprint) jumpStroke.held += dt
  const analog = !!(sx || sy || padState.x || padState.y)
  const snow = run.mode === 'board'
  const grindKey = snow && keys.has('KeyG')
  const grindPad = snow && !!(padState.mask & 4)
  if (grindPad) grindStick = true
  else if (!padState.rx && !padState.ry) grindStick = false
  const modifier = padState.bumper || !!press('ShiftLeft', 'ShiftRight'),
    stunt = modifier || (stuntTouch !== null && !grabSwipe.active),
    grabDirection = snow ? handControl.read(stunt, press('ArrowRight') - press('ArrowLeft'), press('ArrowUp') - press('ArrowDown'), padState) : null,
    [turn, inputY] = pushing((snow && (handControl.arrows || grindKey)) || (run.bike && bikeControls.usingArrows(press))),
    load = jumpTouch !== null || !!press('Space') || !!(padState.mask & 1)
  // Holding Jump down runs straight with one thumb. A steering thumb
  // immediately takes over the direction without changing the stick itself.
  const forward = sprint && Math.hypot(turn, inputY) <= 0.05 ? 1 : inputY
  // Wherever the camera points when he sets off is the way he goes.
  if (run.onFoot && Math.hypot(turn, forward) > 0.05) run.rig += look.release()
  acc += dt
  let strike = null
  while (acc >= 1 / 120) {
    const before = run.mode,
      from = [run.x, run.y, run.z]
    const holding = before === 'board' && jumpStroke.sample(run.b)
    const b = before === 'board' && run.b
    const swipe = b && readSwipe(grabSwipe, b, 'stunt')
    if (b) {
      b.grindInput = null
      const stance = readSwipe(grindSwipe, b, 'grind')
      if (stance || grindKey || grindPad) {
        const dir = stance ?? (grindPad ? [padState.rx, -padState.ry] :
          [press('ArrowRight') - press('ArrowLeft'), press('ArrowUp') - press('ArrowDown')])
        // A centered Grind holds a 50-50. Only the left stick steers the pivot.
        b.grindInput = Math.hypot(...dir) > 0.23 ? dir : [0, 0]
      }
    }
    const steer = b ? readTurn(b, turn, forward) : turn
    const airborne = !!b?.air
    const now = elapsed - acc + 1 / 120
    rail.tick(now)
    liftContact.begin(run, now, 1 / 120)
    if (before === 'bike') rideTrail(1 / 120, steer, forward)
    else run.step(1 / 120, { turn: steer, forward, analog, run: modifier || sprint, stunt: stunt || !!swipe, reach: swipe || grabDirection,
      load: load || holding, preload: sprint ? 0 : jumpStroke.power, tilt: tilting() })
    const restored = before === 'bike' && run.bike.relocated
    if (restored) {
      liftContact.clear()
      behind = 0
      run.bike.prevY = eyeLevel = run.y
      descentAngle = run.bike.grade
      roost.clear()
    }
    const brush = !restored && liftContact.end(run, now, 1 / 120)
    if (brush && !liftContact.crash) sound.event('impact', Math.min(.45, .08 + brush.speed * .04))
    if (before === 'walk' || run.mode === 'walk') footWake.step(run, now)
    debris.step(run, now, before)
    if (firstMotion && (turn || forward || load)) {
      milestone('first steering or jump')
      firstMotion = false
    }
    if (b && airborne !== !!b.air) touchCircle.reset()
    if (before === 'board' && run.mode === 'board') slopes.bump?.(from, run, now, sound)
    if (!liftContact.crash && before === 'air' && (run.mode === 'air' || run.mode === 'crashed')) {
      // Sweep the flight segment. A thin basket wall or an entire panel
      // near the top of the envelope can lie between consecutive positions.
      strike = aloft.strike(from, run, now)
      if (strike) {
        run.x = strike.x
        run.y = strike.y
        run.z = strike.z
        run.contactY = null
        run.crash(strike.kind === 'fabric' ? 'Hit the balloon' : 'Hit the basket')
      }
    }
    const bikeHit = !restored && run.mode === before && resort.cycling.bump(from, run, now, sound)
    if (bikeHit && run.mode === 'crashed' && before !== 'air') tape.reset(now)
    if (run.mode === before && (before === 'board' || before === 'air'))
      forest.brush.pass(from, run, now, sound)
    trip.step(run, before, from, 1 / 120)
    readings.step(run, from[1])
    if (run.b && run.mode === 'board') {
      if (run.told || run.b.parts.length) tally(run.told)
      kit.ride(run, now, 1 / 120, acc < 2 / 120)
      // The tip of a pole at the start of a turn.
      if (run.b.plant && run.b.plant !== planted && run.b.gear === 'ski') sound.event('pole', 0.6)
      planted = run.b.plant
    }
    if (run.mode !== before) changed(before)
    if (combo) settleTricks()
    if (run.mode === 'walk' && run.speed > 0.3 && resort.stop(run.x, run.z)) {
      const car = resort.cabins.entered(run.x, run.y, run.z)
      if (car) boardCabin(car)
    }
    if (liftContact.crash) {
      // The cable and cabin in the hand-off frame must be at contact time.
      elapsed = liftContact.crash.time
      if (before !== 'air') tape.reset(elapsed)
    }
    if (run.f && !run.b && !run.bike) tape.record(run, run.mode !== 'air')
    if (course) {
      if (run.mode === 'air' && before === 'air') gatePassed(course.step(1 / 120, from, run))
    } else if (run.threaded.length > cheered) cheer()
    if (run.f && run.mode === 'air') chain(run.f)
    acc -= 1 / 120
    if (run.mode === 'crashed') {
      acc = 0
      break
    }
  }
  if (run.mode === 'chair' && run.carriedUp(elapsed)) leaveChair()
  if (run.mode === 'air') Impact?.prepare(run)
  kit.flush()
  if (run.mode === 'crashed' && Impact) {
    // Keep the final animated pose, then let rigid bodies take control.
    attire(run.snowy)
    if (run.b) {
      run.b.air ||= 0
      poise(run, pilot.root.quaternion, pilot.root.position)
      // The fitting for a normal ride may raise the rider by the full
      // height of a wall at the tip of a ski. The solver fits the crash.
      const hips = pilot.root.position.clone()
      pilot.update({ time: elapsed, airspeed: run.speed, motion: run.b, snow: kit.stance(run, pilot) })
      pilot.root.position.copy(hips)
    } else pilot.root.position.set(run.x, run.contactY ?? run.y, run.z)
    if (!run.b) pilot.root.rotation.set(bodyPitch(run.f), -run.yaw, -bodyRoll(run.f), 'YXZ')
    if (!run.b) pilot.update({
      time: elapsed,
      cycle: run.cycle,
      walk: run.walk,
      pace: run.pace,
      exitTime: run.f.time,
      trim: run.f.trim,
      tuck: run.f.tuck,
      loop: run.f.loop,
      airspeed: run.speed,
      flight: run.f.flight,
      spread: run.f.spread,
      bank: run.f.bank / MAX_BANK,
      tilt: run.f.tilt / TILT,
      stuntRate: run.f.stuntRate,
      chute: run.f.chute,
    })
    if (run.bike) {
      pilot.root.visible = false
      bikeRig.update(run.bike, 0, elapsed)
      bikeRig.crash(run.bike, (x, z) => run.bike.floor(x, z), pilot)
    }
    if (liftContact.crash?.fabric) snag.catch(pilot.root, liftContact.crash)
    startEye.subVectors(camera.position, pilot.root.position)
    if (head || startEye.length() < 3 || startEye.length() > 11)
      startEye.set(-Math.sin(run.yaw) * 4.2, 1.7, Math.cos(run.yaw) * 4.2)
    // A fast run-in can put a whole skipped frame between the last chase
    // view and the hit. Keep the riding boom length through that handoff.
    if (run.b) startEye.clampLength(0, 5.6 * Math.max(1, look.range))
    head = false
    thudAt = 0
    for (const s of sights) s.move?.(elapsed)
    look.reset()
    settled = 2.6
    roomy = [0, 1]
    impact = new Impact(pilot, run, sights.filter((s) => s.getColliders), strike, kit,
      { lift: resort.lift, hit: liftContact.crash, time: elapsed })
    if (run.bike) bikeRig.attach(impact)
    if (run.b || run.bike) tape.reset(elapsed)
    if (liftContact.crash) tape.start = elapsed - tape.duration
    tape.capture(impact, true)
    screen('play')
    if (strike) sound.balloonHit(strike)
    else if (run.reason !== 'Water landing') sound.event('impact', 0.78)
  } else if (run.mode === 'crashed') {
    sound.pulse(0.78, 0.4, 440)
    result()
  } else if (run.over) result()
  else if (run.touch) {
    if (!cheering && run.landing.points && run.touch.glee > 0.06) {
      cheering = true
      party.shower(elapsed, run)
    }
    packingSounds(run.touch)
  }
}
// Three or more tricks without a pause deserve a word.
let chained = 0
function chain(f) {
  if (f.chain > chained) chained = f.chain
  else if (!f.chain && chained) {
    if (chained > 2) {
      const best = record('chain', chained)
      banner(chained + ' in a row', best.fresh ? 'your longest chain' : 'longest ' + best.best)
      sound.pulse(0.24, 0.2, 660)
    }
    chained = 0
  }
}
// The grip over the rollers of a tower, and doors at a platform.
let ridden = { piece: null, door: 0 }
function rideSounds(car) {
  const s = car.l < resort.lift.loop / 2 ? resort.lift.total - car.l : car.l - resort.lift.loop / 2,
    piece = resort.lift.pieces.findLast((p) => p.from <= s)
  if (piece !== ridden.piece && ridden.piece && car.stop < 0) sound.event('rollers')
  if (car.door > 0.05 !== ridden.door > 0.05) sound.event('doors', car.door > 0.05 ? 1 : 0.8)
  ridden = { piece, door: car.door }
}
let hauled = 0
function packingSounds({ pull, stow }) {
  const step = stow > 0.62 ? 8 : stow > 0.08 ? 7 : Math.ceil(pull * 6)
  if (step > hauled) sound.event(step < 7 ? 'haul' : step === 7 ? 'bundle' : 'flap')
  hauled = step
}
// A hop that ends on the chest is no flight: nothing to replay or score.
function changed(from) {
  // These events can precede the first grounded render frame. Use the
  // surface at touchdown even when the leap began on a different material.
  if (sound.on && (run.mode === 'landed' || (from === 'hop' && run.mode === 'walk'))) {
    const { wet } = hearWater(run.x, run.y, run.z, earYaw())
    sound.material = groundMaterial(run, resort, indoors, run.wetDepth > .01 || wet)
  }
  if (run.mode === 'landed') {
    const { sink, points } = run.landing
    hauled = 0
    sound.event('touchdown', 0.5 + sink * 0.12)
    kick = Math.min(0.8, sink * 0.09)
    // Only the listed starts keep a record of the best distance.
    const best = run.index < 0 ? {} : record('best.' + run.index, run.distance)
    // A checkpoint run ends wherever he comes down.
    if (course) run.touch.wait = true
    if (points) {
      record('points', points)
      celebrate()
    } else banner(run.reason, fmt(run.distance) + ' m' + (best.fresh && best.last ? ' · best' : ''))
    return
  }
  if (from === 'hop' || from === 'tumble' || run.mode === 'hop' || run.mode === 'tumble') {
    if (run.mode === 'air') {
      // He jumped off something and the air took over.
      tape.reset(elapsed)
      tape.record(run, true)
      sound.event('jump', 0.7)
    } else if (run.mode === 'tumble') sound.event('roll')
    else if (from === 'hop' && run.mode === 'walk') {
      const { sink } = run.squash
      sound.event('land', 0.4 + sink * 0.08)
      kick = Math.min(0.7, sink * 0.06)
      if (run.landedFlips) banner(run.landedFlips > 1 ? 'Double flip' : 'Flip landed', '')
    }
    if (run.mode !== 'flop') return
  }
  if (from === 'ride') {
    left()
    return
  }
  if (from === 'board') {
    if (run.mode === 'air') {
      tape.reset(elapsed)
      tape.record(run, true)
      sound.event('jump')
    } else if (run.mode === 'crashed') combo = null
    return
  }
  if (from === 'landed') {
    cheered = 0
    currentHelp = ''
    return
  }
  if (run.mode === 'flop') {
    sound.event('flop', 0.55 + run.flop.hit * 0.07)
    tape.reset()
    cheered = 0
    kick = Math.min(1, 0.35 + run.flop.hit * 0.09)
  } else if (from === 'flop' && run.mode === 'air') {
    tape.reset(elapsed)
  } else if (from === 'flop') {
    currentHelp = ''
  }
}
// On the target: light, paper, a fanfare, and what it was worth.
let party = null,
  cheering = false
function celebrate() {
  cheering = false
  const { points, miss } = run.landing,
    calm = matchMedia('(prefers-reduced-motion: reduce)').matches,
    done = course?.timed && course.clocked(run.landing)
  party.start(elapsed, run, run.landing, calm)
  const el = $('award'),
    [big, name, note] = el.children
  big.textContent = done ? clock(done.time) : '+' + points
  name.textContent = run.reason
  note.textContent = miss.toFixed(1) + ' m from the middle'
  el.classList.toggle('bullseye', run.landing.ring === 0)
  el.hidden = false
  // Restart the animation if it is still on from last time.
  el.style.animation = 'none'
  void el.offsetWidth
  el.style.animation = ''
  const notes = run.landing.ring < 2 ? [523, 659, 784, 1047] : [523, 659, 784]
  notes.forEach((f, i) => setTimeout(() => sound.pulse(0.34, i === notes.length - 1 ? 0.5 : 0.16, f), 120 * i))
}
let kick = 0,
  eyeLevel = 0,
  behind = 0,
  hurry = 0
// How high the ground is under a boot, compared with under the pilot.
const footing = (ahead, side) => {
  const s = Math.sin(run.yaw),
    c = Math.cos(run.yaw)
  const level = run.y - 0.96
  return run.under(run.x + s * ahead + c * side, run.z - c * ahead + s * side, level + 0.42) - level
}
const stuntName = (f, own) => {
  const n = turnsSoFar(f)
  return (
    { flip: 'Half roll', tornado: 'Tornado', frontflip: 'Front flip', backflip: 'Backflip', cork: 'Corkscrew', ...own }[f.stunt] +
    (n > 1 ? ' ×' + n : '')
  )
}
const boardStatus = () => {
  const { b } = run
  if (b.autoCarve) return 'Auto-carve'
  if (b.revert) return 'Revert 180°'
  if (b.rail) {
    // Keep the feedback as continuous as the motion. Score completed
    // half turns separately from the live bearing of the board.
    if (b.rotating) {
      const angle = 5 * Math.round(Math.abs(b.turn - b.entry) * 36 / Math.PI)
      return angle ? 'Rail spin ' + angle + '°' : 'Rail spin'
    }
    if (!b.grindInput && b.grind === '50-50' && Math.abs(Math.sin(b.turn)) > 0.36) return 'Rail pivot'
    return b.grind || b.rail.name
  }
  if (!b.air) return b.tuck > 0.6 ? 'Tuck' : b.brake > 0.5 && run.speed > 1 ? 'Braking' : b.stroke ? 'Pushing' : b.switch ? 'Switch' : b.deep > 0.6 ? 'Powder' : run.gear === 'ski' ? 'Skiing' : 'Snowboarding'
  const half = Math.floor((Math.abs(b.spin) + 0.16) / Math.PI) * 180,
    turn = half ? half + '°' : b.intent < 0 ? 'Spin left' : b.intent > 0 ? 'Spin right' : '',
    flips = Math.round(Math.abs(b.flip) / (Math.PI * 2) + 0.2)
  if (Math.abs(b.cork) > .28) return ['Cork', half || flips ? (half + flips*360) + '°' : '', b.held > .04 ? b.grab : ''].filter(Boolean).join(' ')
  return [flips ? (b.flip > 0 ? 'Backflip' : 'Front flip') : '', turn, b.held > 0.04 ? b.grab : ''].filter(Boolean).join(' ') || 'Air'
}
// The ride since he put his board on.
const readings = new HudReadings()
const tour = { name: '', next: '', asked: -9, points: 0 }
function freshTour() {
  readings.reset()
  const name = inPark(run.start) && parkLine.key === 'pro' ? 'Pro Line' : book?.under(run.x, run.z)?.name ?? 'Off-piste'
  Object.assign(tour, { name, next: name, asked: elapsed, points: 0 })
}
// The map in the corner, twenty times a second at most.
let drawnAt = -9, cornerWidth = 0, cornerHeight = 0
function cornerMap(boarding, air) {
  const box = $('corner'),
    shown_ = indoors < 0.5 && !impact && !run.touch && !(ice.shade(run.x, run.y, run.z) > 0.3)
  if (box.hidden === shown_) box.hidden = !shown_
  if (!shown_ || box.dataset.hud === 'hidden' || (Math.abs(elapsed - drawnAt) < 0.05 && !held)) return
  if (!cornerWidth || !cornerHeight) {
    const canvas = $('cornerOpen').firstElementChild
    cornerWidth = canvas.clientWidth
    cornerHeight = canvas.clientHeight
    if (!cornerWidth || !cornerHeight) return
  }
  drawnAt = elapsed
  if (!corner) drawCorner()
  const goal = course ? course.def.gates[course.i] && course.gates[course.i] : air ? goalOf(run.start) : null
  corner.activeTrail = run.bike && corner.trails[run.bike.route >= 0 ? run.bike.route : run.bike.segment?.route]
  corner.draw(run.x, run.z, boarding ? run.b.way : run.yaw, run.bike ? 370 : air ? 3600 : boarding ? 1150 : run.mode === 'chair' || run.mode === 'ride' ? 1500 : 760, goal && { x: goal.x, z: goal.z, color: course ? '#e0a520' : undefined }, cornerWidth, cornerHeight)
}
function drawCorner() {
  corner = new CornerMap(renderer, atlas, ground.uniforms, $('cornerOpen').firstElementChild)
  const { roads, trails, stream, river, creeks, melt, buildings, cabins, lodge, high } = resort.places
  for (const w of [stream, river, ...creeks, ...melt]) corner.line(w, '#5aa9cb', 1.2)
  for (const w of roads) corner.line(w, '#b59c69', 1.4)
  corner.trails = trails.map(t => corner.line(t.points, '#d9812b', 1.3, [3, 3]))
  corner.line(high.rail.filter((r) => !r[4]), '#3b2a20', 1.4)
  for (const r of book.runs) corner.line(r.points, colours[r.kind], r.kind === 'powder' ? 1.3 : r.kind === 'park' ? 3 : 2, r.kind === 'powder' ? [2, 3] : null, true)
  for (const l of book.lifts) corner.line(l.points, colours.lift, 1.7, null, true)
  for (const [, x, z] of [...buildings, ...cabins.map((c) => ['cabin', ...c])]) corner.dot(x, z, '#8a5a33')
  corner.dot(lodge[0], lodge[1], '#c0561f')
}
function hud(clearance) {
  const bike = run.mode === 'bike' ? run.bike : null, ridingBike = !!bike
  const mapCanvas = $('cornerOpen').firstElementChild
  if ($('corner').dataset.hud === 'hidden') cornerWidth = cornerHeight = 0
  else if (!cornerWidth || Math.abs(elapsed - drawnAt) >= .05 || held) {
    cornerWidth = mapCanvas.clientWidth
    cornerHeight = mapCanvas.clientHeight
  }
  const f = run.mode === 'air' ? run.f : null,
    air = !!f,
    open = f?.opening > 0,
    leap = run.leap,
    riding = run.mode === 'ride',
    landed = run.touch,
    boarding = run.mode === 'board',
    sitting = run.mode === 'chair',
    snowHeight = boarding && run.b.air > 0 ? run.height : 0,
    wings = snowHeight > 14
  const h = air ? clearance : wings ? snowHeight : run.y - 0.96
  const danger = air && !open && readings.warning
  setText(
    $('status'),
    air
      ? open
        ? f.stunt && f.chute === 1
          ? stuntName(f, { roll: 'Canopy roll' })
          : f.trim > 0.4
            ? 'Flare'
            : 'Parachute'
        : f.time < 1
          ? 'Exit'
          : f.stunt
            ? stuntName(f, { roll: 'Barrel roll' })
            : f.inverted
              ? 'Inverted'
              : Math.abs(f.tilt) > 0.7
                ? 'Knife edge'
              : f.tuck > 0.68
                ? 'Tucked dive'
                : f.vy > 1
                  ? 'Climbing'
                  : 'Wingsuit'
      : bike
        ? bike.trick || (bike.air > .14 ? 'Air' : bike.wheelie > .3 ? 'Wheelie' : bike.stoppie > .3 ? 'Stoppie'
          : bike.skid > .4 ? 'Skid' : bike.finished ? 'Finish' : bike.route >= 0 ? clock(bike.time) : bike.auto ? 'Auto ride' : 'Downhill')
      : run.mode === 'flop'
        ? 'Belly flop'
        : run.mode === 'board'
          ? boardStatus()
        : run.mode === 'chair'
          ? 'Chairlift · ' + clock(Math.max(0, (run.perch.lift.L - run.perch.at.s) / run.perch.lift.pace)).replace(/\.\d$/, '')
        : riding
          ? 'Gondola ' + (run.car.i + 1) + ' · ' + (run.car.stop >= 0 ? ['Top station', 'Middle station', 'Valley station'][run.car.stop] : clock(ahead(run.car).at - elapsed).replace(/\.\d$/, ''))
        : run.mode === 'tumble'
          ? 'Roll'
        : run.leap
          ? run.leap.spin
            ? run.leap.spin.axis === 'roll'
              ? 'Side flip'
              : run.leap.spin.dir > 0
                ? 'Backflip'
                : 'Front flip'
            : 'Jump'
        : landed
          ? landed.glee < 1 || landed.fall < 1
            ? run.reason
            : 'Packing up'
        : run.exploring
          ? 'Explore'
          : run.start.name,
  )
  // On the snow: the name of the run, how far down he has come, his points.
  if (boarding && (elapsed - tour.asked > 0.4 || elapsed < tour.asked)) {
    tour.asked = elapsed
    const r = book.under(run.x, run.z)?.name ?? (frostland(run.x, run.z) > 0.5 ? 'Off-piste' : 'Wild ground')
    // A corner of another run is not a change of run.
    if (r === tour.next || held) tour.name = r
    tour.next = r
  }
  $('runName').hidden = $('pace').hidden = !boarding && !bike
  if (bike) {
    const trail = bike.route >= 0 ? levels('bike')[bike.route] : bike.segment && levels('bike')[bike.segment.route]
    setText($('runName'), trail ? trail.name : 'Freeride')
    $('pace').style.setProperty('--k', (bike.route >= 0 ? bike.progress : clamp(run.speed / 28)).toFixed(3))
  } else if (boarding) {
    setText($('runName'), run.b.inPipe ? 'Superpipe' : tour.name)
    $('pace').style.setProperty('--k', clamp((run.speed * 3.6) / 110).toFixed(3))
  }
  cornerMap(boarding, air)
  $('swap').hidden = bike ? (!head && bike.started && run.speed > 2.5) || (!bike.auto && !bike.canAuto) : !(boarding ? run.speed < 1.2 && !run.b.air : run.mode === 'walk' && !run.leap && run.exploring && snowy())
  if (!$('swap').hidden) {
    setText($('swap').lastElementChild, bike ? (bike.auto ? 'Manual' : 'Auto') : run.gear === 'ski' ? 'Snowboard' : 'Skis')
    const u = $('swap').querySelector('use'),
      sign = bike ? '#mtbIcon' : run.gear === 'ski' ? '#snowboard' : '#ski'
    if (u.getAttribute('href') !== sign) u.setAttribute('href', sign)
  }
  hudNumber($('spd'), Math.abs(run.speed) * 3.6)
  hudNumber($('alt'), bike && bike.route >= 0 ? Math.max(0, bike.startY - bike.y) : boarding && !wings ? readings.down : h)
  $('alt').parentElement.classList.toggle('near', air && f.time > 2 && h < 25)
  setText($('heightUnit'), air || wings ? 'm to ground' : boarding || (bike && bike.route >= 0) ? 'm down' : 'm above sea')
  const climbing = air && f.vy > 0.1
  setText(
    $('ratio'),
    bike ? fmt(bike.score) : boarding
      ? fmt(tour.points)
      : climbing
      ? '+' + f.vy.toFixed(1)
      : air && f.vy < -0.1
        ? Math.min(9.9, f.speed / -f.vy).toFixed(1)
        : '–',
  )
  setText($('ratioUnit'), boarding || bike ? 'points' : climbing ? 'm/s up' : 'glide')
  document.querySelector('.glide').hidden = !boarding && !bike && (!air || f.time < 1)
  const hint = $('hint')
  use = air ? null : within()
  const stuntsAvailable = stuntReady(f)
  hint.classList.toggle('above', !!use)
  if (landed && landed.glee === 1 && landed.pull > 0.12) $('award').hidden = true
  hint.classList.toggle('clear', !stuntsAvailable && !use && !run.onFoot)
  const brake = $('grind'), brakeName = bike ? 'Brake' : 'Grind'
  if (brake.lastChild.textContent !== brakeName) {
    brake.lastChild.textContent = brakeName
    brake.querySelector('use').setAttribute('href', bike ? '#discBrake' : '#railSlide')
    brake.ariaLabel = bike ? 'Brake, slide down for wheelie or up for stoppie' : 'Hold and drag to grind'
  }
  brake.hidden = !boarding && !bike
  $('stunt').hidden = !stuntsAvailable && !boarding && !bike
  if (!stuntsAvailable && !tiltPad.hidden) resetTilt()
  tiltPad.hidden = !stuntsAvailable
  const stuntButton = $('stunt')
  const labelText = bike ? 'Tricks' : boarding ? 'Grab' : 'Stunt'
  if (stuntButton.lastElementChild.textContent !== labelText) {
    stuntButton.lastElementChild.textContent = labelText
    stuntButton.querySelector('use').setAttribute('href', bike ? '#mtbIcon' : boarding ? '#handGrab' : '#barrelRoll')
    stuntButton.ariaLabel = bike ? 'Swipe to trick' : boarding ? 'Hold or drag to grab' : 'Hold for stunts'
  }
  stage.classList.toggle('boarding', boarding || ridingBike)
  stage.classList.toggle('cycling', ridingBike)
  $('status').classList.toggle('carving', bike?.auto || boarding && !!run.b.autoCarve)
  stage.classList.toggle('onFoot', run.onFoot)
  stage.classList.toggle('flying', air)
  if (touch) {
    const button = $('jump')
    const load = bike ? bike.load : boarding ? run.b.load : run.mode === 'walk' && !jumpStroke.sprinting ? jumpStroke.power : 0
    button.classList.toggle('loading', load > 0)
    if (load > 0) button.style.setProperty('--preload', Math.round(100 * load) + '%')
  }
  // Only live states, explicit input feedback and the low-altitude
  // warning belong here. The loading screen teaches the controls.
  const gamepad = padState.connected
  let feedback = ''
  if (danger) {
    feedback = gamepad ? 'A to open your parachute' : touch ? 'Tap Deploy to open your parachute' : 'Space to open your parachute'
  } else if (open && !stuntsAvailable) feedback = 'Canopy opening'
  else if (boarding && elapsed < carveNotice?.until) feedback = carveNotice.text
  else if (elapsed < rearHintUntil) feedback = 'Hold the eye to look back'
  else if (touch && boarding && grabSwipe.active && grabSwipe.selected && !run.b.air)
    feedback = grabAt(run.b.gear, ...grabSwipe.selected, jumpStroke.active)
  if (bike) {
    const branch = bike.line || bike.option
    const route = !branch ? '' : branch.type === 'drop' ? 'Drop' : 'Balance beam'
    const fork = !route || bike.line ? route : branch.side < 0 ? route + '  →' : '←  ' + route
    feedback = stuntTouch !== null ? '' : (bikeControls.balance ? ''
      : !bike.started ? (gamepad ? 'Stick ↑ to pedal' : touch ? (bike.canAuto ? 'Pedal ↑ · Tap rider twice for auto' : 'Push stick up to pedal') : bike.canAuto ? 'W to pedal · Z for auto' : 'W to pedal')
      : bike.landTime < 1.25 && !bike.air && bike.trickPoints ? bike.lastTrick + ' · ' + bike.landing + '  +' + bike.trickPoints
      : bike.queued || (!bike.air && fork) || '')
  }
  setText(hint, feedback)
  hint.classList.toggle('urgent', !!danger)
  $('jump').hidden = open || run.mode === 'flop' || !!landed || riding || sitting
  // Out of the door halfway up is an exit like any other.
  const exit = riding && run.car.stop < 0 && run.y - floor(run.x, run.z) > 12
  $('dive').hidden = !run.onFoot && !exit && !wings && !sitting
  setText($('dive').lastChild, exit ? 'Jump out' : sitting ? 'Jump off' : wings ? 'Wings' : 'Dive')
  // What the big button does next: jump, flip, dive, and later the canopy.
  const next = air ? 'Deploy' : !leap ? 'Jump' : leap.flips && (run.ready || run.clearance > 3) ? 'Dive' : 'Flip'
  setText($('jump').lastElementChild, bike?.air >= .17 ? 'Absorb' : jumpStroke.sprinting ? 'Sprint' : next)
  const icon = { Deploy: '#chute', Jump: '#hop', Flip: '#spin', Dive: '#wings' }[next],
    glyph = $('jump').querySelector('use')
  if (glyph.getAttribute('href') !== icon) glyph.setAttribute('href', icon)
  $('ride').hidden = !use
  $('ride').classList.toggle('bindings', use?.act === strap || use?.act === bikeSwitch)
  if (use) setText($('ride'), use.label)
  hudLayout.apply(run, !!stick)
  const state = bike ? 'bike' : use
    ? use.label
    : open
    ? 'canopy'
    : boarding
      ? 'boarding'
    : sitting
      ? 'sitting'
    : air
      ? 'flying'
      : run.exploring && !run.ready
        ? 'exploring'
        : 'walking'
  const helpKey = state + gamepad + stuntsAvailable + !!landed + riding + exit
  if (currentHelp !== helpKey) {
    currentHelp = helpKey
    const items = air
      ? [
          ['A D', 'Steer'],
          ['W', 'Dive'],
          ['S', open ? 'Flare' : 'Pull up'],
        ]
      : landed
        ? []
        : [
            ['W A S D', 'Move'],
            ...(riding ? [] : [['Shift', 'Sprint']]),
          ]
    if (boarding) items.splice(0, 9, ['A D', 'Lean, spin'], ['W', 'Faster'], ['S', 'Brake'], ['Space', 'Jump, hold: higher'], ['Shift + arrows', 'Grab'], ['G + arrows', 'Grind'], ['F', 'Push'], ['B', 'Walk'])
    if (sitting) items.length = 0
    if (stuntsAvailable) items.push(['Q E', 'Tilt'], ['Shift', 'Stunt'])
    if (!open && !landed && !riding && !boarding && !sitting) items.push(['Space', air ? 'Deploy' : 'Jump'])
    if (riding) exit && items.push(['X', 'Jump out'])
    else if (sitting) items.push(['X', 'Jump off'])
    else if (!air && !landed && !boarding) items.push(['X', 'Dive'], ['Q', 'Roll'], ...(snowy() && use?.act !== strap ? [['B', run.gear === 'ski' ? 'Skis on' : 'Strap in']] : []))
    if (use) items.push(['E', use.label])
    else if (state === 'exploring') items.push(['R', 'Return'])
    if (gamepad && !landed) {
      items.length = 0
      items.push(['L', air ? 'Fly' : 'Move'], ['R', 'Look'], ['Y', 'View'])
      if (stuntsAvailable) items.push(['LT RT', 'Tilt'])
      if (stuntsAvailable || boarding) items.push([boarding ? 'LB + right stick' : 'LB', boarding ? 'Grab' : 'Stunt'])
      if (!open && !sitting) items.push(['A', boarding ? 'Jump, hold: higher' : air ? 'Deploy' : 'Jump'])
      if (boarding) items.push(['B', 'Walk'])
      else if (!air) items.push(['RT', sitting ? 'Jump off' : 'Dive'], ...(sitting ? [] : [['B', 'Roll']]))
      if (use) items.push(['X', use.label])
    }
    if (bike) {
      items.length = 0
      items.push(...(gamepad ? [['L', 'Pedal'], ['LT', 'Brake'], ['A', 'Jump'], ['LB R', 'Tricks'], ['↑', 'Auto']]
        : [['W A S D', 'Ride'], ['Space', 'Jump'], ['Shift ↑', 'Tricks'], ['G', 'Brake'], ['Q E', 'Balance'], ['Z', 'Auto'], ['V', 'Walk']]))
    }
    $('help').innerHTML = items
      .map(
        ([k, t]) =>
          '<span>' +
          k
            .split(' ')
            .map((key) => '<kbd>' + key + '</kbd>')
            .join('') +
          t +
          '</span>',
      )
      .join('')
  }
  // In the air the marker shows the landing field, on foot the nearest lift.
  const label = $('course'),
    goal = air || !run.exploring ? goalOf(run.start) : nearestLift(),
    dist = Math.hypot(run.x - goal.x, run.z - goal.z)
  landing.set(goal.x, goal.level + 15, goal.z).project(camera)
  beacon()
  label.hidden =
    !!bike || !!course ||
    !(air || run.exploring) ||
    // No lift goes up the Fourteeners.
    (!air && run.exploring && highland(run.x, run.z) > 0.5) ||
    riding ||
    sitting ||
    // On a short screen the lift diamond can land on the top riding hint.
    (boarding && (run.speed > 3 || (hint.textContent && (0.5 - 0.5 * landing.y) * viewportH < 110))) ||
    indoors > 0.5 ||
    dist < (air ? 71 : 26) ||
    landing.z >= 1 ||
    landing.z <= -1 ||
    Math.abs(landing.x) > 0.92 ||
    Math.abs(landing.y) > 0.82 ||
    (air && f.time < 1.8) ||
    // Hide a projected lift behind the touch controls as a whole. Leaving
    // part of its caption visible beside Grab or Dive looks like a button.
    (touch && !air && (1 - landing.x) * viewportW / 2 < 155) ||
    // The small map lies there, and shows the same.
    (cornerWidth && !$('corner').hidden && 0.5 + landing.x * 0.5 > 1 - (cornerWidth + 74) / viewportW && 0.5 - landing.y * 0.5 < (cornerHeight + 104) / viewportH) ||
    (Math.abs(landing.x) < 0.14 && landing.y < 0.01 && landing.y > -0.41)
  if (!label.hidden) {
    label.style.setProperty('--field-x', 50 + landing.x * 50 + 'vw')
    label.style.top = 50 - landing.y * 50 + '%'
    setText(label.lastElementChild, (air ? '' : goal.chair ? 'Lift ' : 'Gondola ') + fmt(dist) + ' m')
  }
}
// On the winter side that is the foot of a chairlift.
function nearestLift() {
  if (!snowy()) return resort.nearest(run.x, run.z)
  const l = slopes.lifts.reduce((a, b) => (Math.hypot(b.x0 - run.x, b.z0 - run.z) < Math.hypot(a.x0 - run.x, a.z0 - run.z) ? b : a))
  return { x: l.x0 + l.ux * 3, z: l.z0 + l.uz * 3, level: l.masts[0].ground, chair: true }
}
// Points at the next ring. Past the rim of the picture it sticks to the edge
// and turns into an arrow.
const aim = new T.Vector3()
function beacon() {
  const el = $('beacon'),
    tally = $('tally'),
    show = !!course && !run.touch
  el.hidden = tally.hidden = !show
  if (!show) return
  const g = course.goal(),
    dist = Math.hypot(g.x - run.x, g.y - run.y, g.z - run.z)
  aim.set(g.x, g.y, g.z).applyMatrix4(camera.matrixWorldInverse)
  const behind = aim.z > -0.1
  aim.applyMatrix4(camera.projectionMatrix)
  if (behind) aim.multiplyScalar(-1)
  // Clear of the buttons at the bottom and the numbers at the top.
  const w = camera.aspect < 0.8 ? 0.72 : 0.86,
    top = 0.62,
    low = touch ? -0.3 : -0.72,
    out = behind || Math.abs(aim.x) > w || aim.y > top || aim.y < low
  let { x, y } = aim
  if (out) {
    if (behind && Math.hypot(x, y) < 1) y -= 1
    const k = Math.min(w / Math.max(1e-3, Math.abs(x)), (y > 0 ? top : -low) / Math.max(1e-3, Math.abs(y)))
    x *= k
    y *= k
  }
  el.classList.toggle('out', out)
  // Leave the ring centered on the goal. In portrait the pilot flies just
  // below center, so put the caption over a low ring when there is room.
  // Use two thresholds so a slight change of pitch cannot flicker the text.
  const h = viewportH
  const size = (g.r / dist / Math.tan((camera.fov * Math.PI) / 360)) * h * 0.5
  const radius = out ? 22 : clamp(size + 6, 22, 150)
  const upperEdge = (0.5 - y * 0.5) * h - radius
  const threshold = Math.max(240, h * 0.37) - (el.classList.contains('above') ? 20 : 0)
  el.classList.toggle('above', touch && camera.aspect < 0.9 && upperEdge > threshold)
  el.classList.toggle('near', !out && size > 13)
  el.style.setProperty('--size', radius + 'px')
  el.style.left = 50 + x * 50 + '%'
  // At a cliff start the first gate is below view and the arrow would sit
  // on the walker. Ease it above the helmet as the gate leaves the screen.
  // Preserve the bearing, and never move an actual on-screen ring.
  const lift = touch && run.onFoot && out && camera.aspect < 0.9 && h >= 560
    ? clamp((low - aim.y) * 6) * clamp((0.7 - Math.abs(x)) * 4) * 25
    : 0
  el.style.top = 50 - y * 50 - lift + '%'
  el.style.setProperty('--turn', Math.atan2(x * camera.aspect, y) + 'rad')
  setText(el.children[1], dist < 1000 ? fmt(dist) + ' m' : (dist / 1000).toFixed(2) + ' km')
  setText(el.lastElementChild, g.name)
  const ring = course.i < course.gates.length ? course.i + 1 + ' / ' + course.gates.length : 'Land'
  const progress = course.i < course.gates.length ? 'Ring ' + ring : 'Target'
  // What matters is large: the clock in a race, the ring otherwise.
  setText(tally.firstElementChild, course.timed ? clock(course.time) : ring)
  setText(tally.lastElementChild, course.timed ? progress : clock(course.time))
  const step = course.i + '/' + course.gates.length
  if (tally.dataset.step !== step) {
    tally.dataset.step = step
    tally.style.setProperty('--completed', 100 * course.i / course.gates.length + '%')
  }
}
// Camera easing that carries over from one frame to the next.
const snowline = (x, z) => Math.max(floor(x, z), park.top(x, z))
function follow(dt) {
  const glance = mode === 'play' && !impact && (rearPointer !== null || rearKey !== null || keys.has('KeyL') || padState.lookBack)
  if (glance) rearHintUntil = 0
  if (glance !== rear.held) $('lookBack').setAttribute('aria-pressed', String(glance))
  rear.update(dt, glance)
  look.update(dt, rear.amount > 0 || !!mouse || run.mode === 'ride' || run.mode === 'chair', run.onFoot && run.push > 0.05)
  if (run.mode === 'ride') rideSounds(run.car)
  kick *= Math.exp(-dt * 7)
  // Uneven ground moves the boots, not the camera, and a jump lifts him up the
  // picture. In flight it stays with him and only makes up what it is behind.
  if (run.mode === 'ride' || run.mode === 'chair') eyeLevel = run.y
  else if (run.mode === 'bike') {
    const b = run.bike
    // Filter tyre chatter without lagging a whole bike length down a chute.
    behind = clamp((behind + (run.bike.prevY ?? run.y) - run.y) * Math.exp(-dt * (b.air ? 8 : 18)), -.39, .4)
    b.prevY = run.y
    eyeLevel = run.y + behind - .075 * b.compress
    // Let the wheels separate in silhouette during a trick. Ramp the
    // angle in over the extension and settle back before the next corner.
    const extension = b.trick ? smooth(0, .35, b.trickPhase) * smooth(.97, .58, b.trickPhase) : 0
    const pose = Math.max(extension, b.wheelie, b.stoppie)
    bikeAside = mix(bikeAside, pose, 1 - Math.exp(-dt * (pose > bikeAside ? 9 : 7)))
    // Read the runout instead of following the abrupt pitch of each lip.
    const reach = clamp(b.speed * .78, 6, 17)
    const ahead = world.height(b.x + reach * Math.sin(b.heading), b.z + reach * Math.cos(b.heading))
    const grade = Math.atan2(b.y - ahead, reach)
    descentAngle = mix(descentAngle, clamp(mix(b.air ? b.pitch : b.grade, grade, b.air ? .84 : .62), -.31, .97), 1 - Math.exp(-dt * 5))
  }
  else if (run.mode === 'board') {
    snowFollow.update(run.b, run.y, dt)
    eyeLevel = snowFollow.y - 0.085 * snowFollow.dip
    behind = eyeLevel - run.y
  }
  else if (run.mode === 'air') {
    behind = (Math.abs(behind) > 3 ? 0 : behind) * Math.exp(-dt * 4)
    eyeLevel = run.y + behind
  } else {
    const level = run.y - (run.mode === 'flop' ? 0.62 : run.mode === 'tumble' ? 0.3 : 0)
    if (Math.abs(level - eyeLevel) > 4) eyeLevel = level
    else eyeLevel = mix(eyeLevel, level, 1 - Math.exp(-dt * (run.mode === 'hop' ? 6 : 9)))
    behind = eyeLevel - run.y
  }
  hurry = mix(hurry, run.mode === 'air' || run.mode === 'ride' || run.mode === 'chair' ? 0 : run.mode === 'board' ? 0.8 * smooth(6, 22, run.speed) : smooth(4.2, 7.4, run.speed), 1 - Math.exp(-dt * 4))
  zoom = mix(zoom, run.mode === 'ride' || run.mode === 'chair' ? 0 : smooth(16, 104, run.speed), 1 - Math.exp(-3.1 * dt))
}
function render(dt, clearance = aboveLedges(run.x, run.y, run.z)) {
  fitForDraw()
  // The results take the foot of the screen, so he moves up out of their way.
  // On the title he stands over the name of the place.
  if (mode === 'result' || (mode === 'home' && camera.aspect < 1)) {
    const { clientWidth: w, clientHeight: h } = canvas
    camera.setViewOffset(w, h, 0, h * (mode === 'home' ? 0.13 : camera.aspect < 1 ? 0.3 : 0.16), w, h)
  }
  if (impact) {
    observeImpact(dt)
    return
  }
  const home = mode === 'home' || (['select', 'settings'].includes(mode) && overlayOrigin === 'home')
  const t = run.touch,
    f = t ? null : run.f,
    fly = f?.flight || 0,
    // How much the view belongs to the canopy. It comes down with it.
    chute = t ? 1 - smooth(0.1, 1, t.fall) : f?.chute || 0,
    bank = f?.bank || 0,
    pitch = f?.pitch || 0
  const narrow = clamp(1.26 - camera.aspect, 0, 1)
  pos.set(run.x, run.y, run.z)
  digIn(run)
  const bike = run.bike
  if (bike) bikeRig.update(bike, dt, elapsed, head && !home)
  pilot.root.visible = !bike && (!head || home)
  pilot.root.position.set(
    pos.x + Math.sin(run.yaw) * run.nudge,
    pos.y + run.lift,
    pos.z - Math.cos(run.yaw) * run.nudge,
  )
  const swing = t ? Math.exp(-9 * t.age) : 0,
    leap = run.leap,
    boarding = run.mode === 'board',
    sitting = run.mode === 'chair'
  if (boarding) poise(run, pilot.root.quaternion, pilot.root.position)
  else pilot.root.rotation.set(
    f ? bodyPitch(f) : t ? t.pitch * swing : (leap?.loop ?? run.tumble?.loop ?? 0),
    -run.yaw,
    f ? -bodyRoll(f) : t ? -t.roll * swing : -(leap?.roll ?? 0),
    'YXZ',
  )
  // Into the wingsuit as soon as he flies, into the jacket as soon as he rides.
  if (run.mode === 'air' && !run.hop) run.snowy = false
  attire(run.snowy)
  if (bike) pilot.root.position.copy(bikeRig.center)
  else if (boarding || sitting) pilot.update({ time: elapsed, airspeed: run.speed, motion: run.b, snow: boarding ? kit.stance(run, pilot) : null, chair: sitting ? { time: elapsed, board: run.perch.kit } : null })
  else pilot.update({
    time: elapsed,
    dt,
    touch: t,
    near: f?.chute === 1 ? 1 - smooth(1, 6, clearance) : 0,
    walk: run.walk,
    pace: run.pace,
    lean: run.yawRate,
    flop: run.flop,
    hop: !!f && run.hop,
    curl: run.curl,
    spring: run.spring,
    fall: leap ? -leap.vy / 6 : 0.4,
    side: leap?.side ?? 0,
    preload: run.preload,
    squash: run.squash,
    footing: f || leap || run.tumble ? null : footing,
    exitTime: f?.time,
    cycle: run.cycle,
    trim: f?.trim,
    tuck: f?.tuck,
    loop: f?.loop,
    airspeed: run.speed,
    flight: fly,
    spread: f?.spread || 0,
    stuntRate: f?.stuntRate || 0,
    bank: bank / MAX_BANK,
    tilt: (f?.tilt || 0) / TILT,
    chute: f?.chute || 0,
    crashed: run.mode === 'crashed',
  })
  kit.show(pilot, boarding ? 'ride' : sitting && run.perch.kit ? 'chair' : run.snowy && pilot.snowing && pilot.root.visible ? 'back' : null, run.b?.gear ?? run.gear)
  follow(dt)
  const introSwing = home ? Math.sin(elapsed * 0.133) * 0.027 : 0
  // Step aside while he packs, or his back would hide it all.
  // If he has hit the target, once round him to see his face first.
  const glad = t && t.glee < 1 ? smooth(0.04, 0.4, t.glee) * (1 - smooth(0.78, 1, t.glee)) : 0,
    aside = mode === 'result' && t ? 2.62 : t ? (t.wait ? 0.45 : 0.62) * smooth(0.5, 1, t.fall) * (1 - smooth(0.45, 1, t.stow)) * (1 - glad) + 2.45 * glad : 0
  // Lying on his side he is seen a little from above it, or he would be a stick.
  const snowChase = boarding && !head && !home,
    lead = snowChase ? snowFollow.lead * (0.5 + 0.16 * narrow) : 0,
    steep = boarding ? snowFollow.pitch : 0
  const showBike = bike && !home && !head ? -bikeAside * mix(.395, .175, narrow)
    * (1 - rear.amount) * smooth(1.1, .2, Math.abs(look.yaw)) : 0
  const offset = showBike - lead * 0.23 + look.yaw + aside + 0.2 * (f?.tilt || 0) + introSwing - (home ? 0.18 * narrow : 0) - (sitting ? 0.62 : 0)
  const yaw = run.rig + rear.yaw(offset), tilt = rear.tilt(look.pitch)
  const front = bike && !home
    ? (head ? -.275 : -.296 + .05 * bikeAside) - .83 * descentAngle
    : home
    ? -0.378 - 0.078 * narrow + Math.sin(elapsed * 0.17) * 0.012
    : (head ? -0.16 : -0.39) +
      pitch * (head ? 0.91 : 0.71 + 0.18 * smooth(0.2, 1.15, -pitch)) -
      0.105 * fly +
      (boarding ? (head ? 0.06 : 0.195) + 0.84 * steep + 0.22 * Math.min(0, steep + 0.48) : sitting ? 0.3 : 0)
  // Look up the slope behind the rider, or back along the flight path.
  const back = (head ? -0.1 : -0.22) + (bike ? descentAngle * .8 : boarding ? -0.84 * steep : -0.76 * pitch)
  const dy = mix(front, back, rear.amount) + (home ? 0 : tilt)
  if (!home) pos.y = eyeLevel
  camera.fov = bike && !home ? (head ? 91 : 56) + narrow * 13 + smooth(3, 25, run.speed) * 9 : snowChase ? 56 + 13 * narrow + 6 * snowFollow.speed + 2 * snowFollow.float : home ? 66 + 9 * narrow : (head ? 79 : tight ? 71 : 63) + zoom * 19 + 14 * narrow + 5 * hurry
  camera.updateProjectionMatrix()
  if (head && !home) {
    camera.position.copy(pos)
    // In a cabin he bends down to the windows.
    camera.position.y += (run.mode === 'ride' ? 0.44 : 0.71) * (1 - fly) + 0.18 * fly
    if (bike) {
      // Set the action camera just behind eye level so the stem, cables
      // and fork stay visible at the bottom of the wide helmet view.
      camera.position.copy(bikeRig.head)
      const back = (.225 + .075 * narrow) * Math.cos(bike.pitch)
      camera.position.x -= back * Math.sin(run.rig)
      camera.position.z += back * Math.cos(run.rig)
      camera.position.y += .24 * Math.sin(bike.pitch)
    }
    camera.rotation.set(dy + (f?.loop || 0), -yaw, -bank * 0.65 - (f?.roll || 0) - 0.62 * (f?.tilt || 0), 'YXZ')
  } else {
    const dist = home
      ? 3.72 + 1.05 * narrow
      : 4.2 + (bike ? .4 + smooth(4, 23, run.speed) * .9 : 0) -
        1.08 * fly +
        (boarding ? 0.40 + 0.46 * snowFollow.speed + 0.35 * snowFollow.float + 0.18 * narrow : sitting ? 1.6 : 0) +
        chute * 5.55 +
        // Room to watch the canopy come in over the grass.
        (t ? 1.5 * (1 - chute) * (1 - smooth(0.6, 1, t.pull)) : 0) +
        narrow * (0.84 + 1.25 * fly + 2 * chute)
    if (!home) {
      target.copy(pos)
      if (t) target.y += 2.35 * chute
      else if (chute) canopyFocus(target, f)
      // From outside the cabin when he rides, clear of its walls.
      const riding = run.mode === 'ride',
        afoot = run.mode !== 'air' && !riding && !boarding && !bike,
        reach = dist * (1 - 0.36 * indoors) * look.range + (riding ? 3.6 : 0)
      if (boarding) {
        boom = snowFollow.chase(camera, target, yaw, dy, reach, burrow ? floor : snowline, enclosed, dt, tilt, burrow)
        // Pan through the turn without moving the pivot into a bank on
        // the uphill side. Cap the pan on a tight zoom or while orbiting.
        const ahead = lead * (1 - rear.amount) * Math.min(1, look.range) * Math.max(0, Math.cos(look.pitch)) * Math.max(0, Math.cos(look.yaw))
        camera.rotateY(-Math.atan2(ahead, reach))
      } else {
        const room = chase(camera, target, yaw, dy, reach, bike && !burrow ? snowline : floor, afoot || bike ? enclosed : contact)
        if (showBike) camera.rotateY(showBike * .26)
        // Close in at once when something is in the way, ease out again after.
        boom = dt && (afoot || bike || burrow) ? Math.min(room, mix(boom, room, 1 - Math.exp(-dt * 5))) : room
        if (boom < room) camera.position.lerp(target, 1 - boom / room)
      }
      // Only a walker backed into a wall may switch to the helmet view.
      tight = afoot && !t && !sitting && boom < (tight ? 1.4 : 0.95)
      if (tight) {
        camera.position.copy(pos)
        camera.position.y += 0.68
        pilot.root.visible = false
      }
    } else {
      const l = dist * Math.cos(dy)
      camera.position.set(
        pos.x - Math.sin(yaw) * l,
        pos.y - dist * Math.sin(dy),
        pos.z + Math.cos(yaw) * l,
      )
      // Avoid putting the chase view inside a cliff on steep exits.
      if (burrow) chase(camera, pos, yaw, dy, dist, floor, contact)
      for (let k = 1; k <= 6 && !burrow; k++) {
        const u = k / 6
        const ground = run.floor(mix(pos.x, camera.position.x, u), mix(pos.z, camera.position.z, u))
        camera.position.y = Math.max(camera.position.y, pos.y + (ground + 0.3 - pos.y) / u)
      }
      target.copy(pos)
      const compactPark = inPark(run.start) && camera.aspect > 1 && innerHeight <= 520
      if (compactPark) target.y -= .38
      else if (home) target.x -= dist * 0.225 * camera.aspect * (1 - smooth(0.22, 0.6, narrow))
      camera.lookAt(target)
    }
    camera.rotateX(bike && !home ? .095 : snowChase ? 0.085 + 0.012 * narrow - 0.052 * snowFollow.float : home ? 0.128 + (inPark(run.start) ? -0.135 : 0.014) * narrow : 0.126 * (1 - chute) + 0.024 * fly)
    camera.rotateZ(-bank * 0.24 - 0.093 * Math.sin(f?.roll || 0) - 0.05 * (f?.tilt || 0))
  }
  if (f && !home) {
    // Small angular buffet, never displace the collision body.
    const force = zoom * (0.0011 + 0.0024 * zoom + 0.0018 * (1 - smooth(4, 80, clearance))) * fly
    camera.rotateX(force * (Math.sin(elapsed * 32) + 0.57 * Math.sin(elapsed * 65)))
    camera.rotateY(force * (Math.sin(elapsed * 25) + 0.4 * Math.sin(elapsed * 41)))
  }
  if (bike && !home) camera.rotateZ(bike.lean * (head ? .3 : .09))
  if (snowChase) camera.rotateZ(-snowFollow.bank * 0.026)
  if (kick > 0.01 && !snowChase) camera.rotateX(kick * 0.05 * Math.sin(elapsed * 41))
  camera.updateMatrixWorld()
  if (mode === 'play') hud(clearance)
  drawWorld(pilot.root.position, elapsed)
}
// Direct light where he is. For any other hour than the painted one it is worked
// out from the land, now and then.
const beam = { at: -9, was: 1, to: 1 }
function sunAt(p, time) {
  if (!daylight.cast) return (beam.was = beam.to = probe((p.x - X0) / SPAN, (p.z - Z0) / DEEP))
  if (Math.abs(time - beam.at) > 0.16) {
    beam.at = time
    beam.to = sunlit(world.height, p.x, p.y + 0.6, p.z)
    if (held) beam.was = beam.to
  }
  return (beam.was += (beam.to - beam.was) * 0.12)
}
// After dark he switches on the lamp on his helmet.
function headlamp(indoors_) {
  const { night } = daylight.now,
    on = night > 0.15 && !indoors_ && !impact && ['board', 'bike', 'walk', 'hop', 'landed'].includes(run.mode),
    way = run.b ? run.b.way : run.yaw,
    down = run.b ? 0.24 - (snowFollow.pitch ?? 0) * 0.75 : 0.26
  air.headAt.value.set(pilot.root.position.x + Math.sin(way) * 0.12, pilot.root.position.y + 0.72, pilot.root.position.z - Math.cos(way) * 0.12, on ? 1.15 * smooth(0.15, 0.7, night) : 0)
  air.headTo.value.set(Math.sin(way) * Math.cos(down), -Math.sin(down), -Math.cos(way) * Math.cos(down))
}
// Everything that ordinary materials know about the light.
let aimed = null
function relit(o) {
  if (!sunlight) return
  sunlight.position.copy(sun)
  sunlight.color.setRGB(o.direct[0] / 3.05, (0.812 * o.direct[1]) / 2.8, (0.604 * o.direct[2]) / 2.42)
  const lum = (c) => c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1,
    k = o.late ? mix(1, clamp((lum(o.low) + lum(o.zenith)) / 1.1, 0.02, 1.1), o.late) : 1
  scene.environmentIntensity = 0.62 * k
  pilot?.root.traverse((m) => {
    if (m.material?.envMap) m.material.envMapIntensity = (m.material.userData.env ??= m.material.envMapIntensity) * k
  })
  if (shadows && (!aimed || aimed.angleTo(sun) > 0.006)) {
    aimed = sun.clone()
    shadows.aim()
  }
}
// Every lamp of the valley, for the map of lights: masts, lift stations, houses.
function lamps(paint) {
  park?.floodlights?.(paint)
  const { places } = resort
  for (const m of planMasts(places)) {
    paint(...m.aim, m.half * 2.6, false, 0.62)
    paint(m.x, m.z, 9, false, 0.5)
  }
  for (const [a, b] of places.lifts) for (const [x, z] of [a, b]) paint(x, z, 42, true, 0.7)
  for (const h of resort.homes.homes) paint(h.x, h.z, 24, true, 0.42)
  for (const [, x, z] of places.buildings) paint(x, z, 20, true, 0.34)
  paint(places.lodge[0], places.lodge[1], 62, true, 0.6)
}
// The snow gear is fetched when it is first needed.
let wardrobe = null, retryGear = 0
addEventListener('online', () => { retryGear = 0 })
function snowGear() {
  if (wardrobe || performance.now() < retryGear) return wardrobe
  const sew = q => snowsuit(atlas, atlas.sky, mirrored, q)
  wardrobe = pilot.winterize(sew, lowOnly() ? 0 : tier).catch(e => {
    wardrobe = null
    retryGear = performance.now() + 15000
    console.warn('No snow gear', e)
  })
  return wardrobe
}
function attire(snow) {
  if (snow) snowGear()
  pilot.dress(snow)
}
let adapted = 0,
  adaptedAt = -9
function drawWorld(point, time, speed = impact ? 0 : run.speed, finish = null) {
  footWake.update(time, mode === 'play' && !impact, run, pilot)
  air.airTime.value = time
  air.alpine.value = thinAir(camera.position.x, camera.position.z)
  // Kilometres of haze and a glove in front of the lens share one depth
  // buffer, so the near plane moves out whenever nothing is close to it.
  const eye = camera.position,
    hall = resort?.homes.inside(point.x, point.y, point.z),
    looking = resort?.homes.inside(eye.x, eye.y, eye.z),
    // During a close pass the cabin can be right in front of the lens
    // even with the pilot several metres away. Keep its near wall intact.
    byLift = resort?.lift.nearLine(eye.x, eye.y, eye.z, 3),
    near = clamp(Math.min(eye.distanceTo(point) * 0.22, (eye.y - floor(eye.x, eye.z, eye.y)) * 0.4, looking || hall || byLift || world.within(eye.x, eye.y, eye.z) ? 0.1 : 9), 0.1, 1.4)
  if (Math.abs(near - camera.near) > 0.02) {
    camera.near = near
    camera.updateProjectionMatrix()
  }
  const light = sunAt(point, time)
  const above = point.y - floor(point.x, point.z, point.y)
  const lift = smooth(40, 400, above)
  indoors = held ? +!!hall : mix(indoors, +!!hall, 1 - Math.exp(-Math.abs(time - adaptedAt) * 4))
  if (indoors < 0.002) indoors = 0
  // Down in the ice it is dim and blue.
  const deep = ice.shade(point.x, point.y, point.z)
  headlamp(hall)
  sunlight.intensity = 3.3 * mix(light, 1, lift) * (1 - 0.94 * indoors) * (1 - Math.min(1, deep * 1.3))
  const [r, g, b] = daylight.now.sky
  skylight.color.setRGB(mix(0.62, 0.22, deep) * (r / 0.62), mix(0.76, 0.56, deep) * (g / 0.79), b / 1.08)
  // Under the moon he would be a black shape on the snow.
  skylight.intensity = (tier ? 1.1 : 2.1) * (1 - 0.45 * deep) * (1 + 1.9 * daylight.now.night)
  // The fire and the lamps on him.
  hearth.intensity = 7 * indoors
  if (hall) hearth.position.set(...hall.glow(point.y))
  // Eyes open up under the trees and in the gorge, and close again slowly.
  const want = looking ? 1.15 : mix(daylight.now.eye * mix(mix(1.95, 1.15, daylight.now.night), 1, Math.max(light, smooth(18, 90, above))), 1.3, ice.shade(eye.x, eye.y, eye.z))
  adapted = Math.abs(time - adaptedAt) > 0.5 || !adapted ? want : mix(adapted, want, 1 - Math.exp(-Math.abs(time - adaptedAt) * 1.8))
  adaptedAt = time
  renderer.toneMappingExposure = adapted
  const preparing = performance.now()
  stream.begin(camera.position, time)
  snag?.update(time)
  // Keep the CPU visibility tests in step on replay seeks as well.
  if (mode === 'replay') camera.updateMatrixWorld()
  ground.update(camera)
  dome(camera)
  // The test build has no frames to spread the work over.
  for (const s of sights) s.update?.(camera, time, point, held)
  stream.end()
  lights(mode === 'replay' || mode === 'home' ? null : course, time)
  party.update(mode === 'replay' ? -1e9 : time)
  debris(tape, mode === 'replay' ? time - tape.start : tape.duration, time)
  pilot.lod(camera.position.distanceTo(pilot.root.position))
  const submitting = performance.now()
  if (statsVisible) stats.sample('scene', submitting - preparing)
  gpu?.begin()
  roost?.draw(time)
  shadow.draw(run.bike ? bikeRig : null, run.mode === 'bike' ? run.bike : null)
  shadows.draw(point, time * 1000, economy)
  mirror.draw(camera, held, economy)
  if (finish) finish()
  else lens.render(smooth(26, 104, speed))
  gpu?.end()
  submission = performance.now() - submitting
  if (statsVisible) stats.sample('submit', submission)
}
function showReplay(dt) {
  digIn(pilot.root.position)
  const frame = player.update(dt, camera, pilot, impact ? impactFloor : floor, contact, aboveLedges, impact?.seaAt)
  if (!frame) return
  fitForDraw()
  mist.visible = !!tape.splash && frame.t >= tape.splash.t
  if (mist.visible) {
    mist.position.set(tape.splash.x, tape.splash.y + 0.035, tape.splash.z)
    animateSplash(frame.t - tape.splash.t)
  }
  drawWorld(pilot.root.position, frame.clock, frame.speed)
}
let firstMotion = true
function simulate(dt) {
  // Keep world motion (cabins, riders, water) on the same clock as the pilot.
  if (impact) {
    const before = impact.time
    tick(dt)
    // The world goes on while he lies there.
    elapsed += !impact || impact.finished ? dt : impact.time - before
  } else {
    elapsed += dt
    // The cabin he stands in has to be where it is now, not a frame ago.
    if (run.mode === 'ride') resort.move(elapsed)
    if (run.mode === 'chair') run.carriedUp(elapsed)
    if (mode === 'play') tick(dt)
  }
}
function playSound(dt, listener, clearance) {
  if (!sound.ctx || !sound.enabled || !sound.volume) return
  const flight = run.mode === 'air' && !impact ? run.f : null
  const walking = !impact && (run.mode === 'walk' || run.mode === 'landed')
  const area = surroundings(listener)
  const b = run.mode === 'board' && !impact ? run.b : null
  sound.update(impact?.speed ?? run.speed, walking ? run.walk : 0, true, dt, {
    ...area,
    y: listener.y,
    material: walking ? groundMaterial(run, resort, indoors, run.wetDepth > .01 || area.wet) : undefined,
    wetDepth: run.wetDepth,
    cycle: walking ? run.cycle : null,
    roll: flight?.roll ?? b?.spin ?? 0,
    loop: flight?.loop ?? b?.flip ?? 0,
    tuck: flight?.tuck, stuntRate: flight?.stuntRate,
    bank: flight?.bank ?? b?.lean ?? 0,
    bankRate: flight?.bankRate, tiltRate: flight?.tiltRate,
    tilt: flight?.tilt, vy: flight?.vy, chute: flight?.chute, spread: flight?.spread,
    near: clearance,
    bike: !impact ? run.bike : null,
    board: b && !b.air ? { speed: run.speed, scrape: b.scrape, loose: b.deep, rail: !!b.rail,
      ski: b.gear === 'ski', pressure: b.press, hard: air.fresh.value < 0 } : null,
    underwater: !!impact && impact.center.y < impact.sea,
  })
}
let lastInput = 0
const wake = () => { lastInput = performance.now() }
for (const event of ['pointerdown', 'pointermove', 'wheel', 'keydown']) addEventListener(event, wake, { passive: true })
function loop(now) {
  requestAnimationFrame(loop)
  if (document.hidden || lost || held) return
  const raw = (now - last) * 0.001,
    dt = clamp(raw, 0, 0.15)
  // Let the background rest without reducing gamepad polling or changing
  // the rate of simulation during play. Leave last at the last presentation.
  if (mode === 'home' && now - lastInput > 2500 && raw < (saver ? .080 : .039)) {
    pollPad(0)
    return
  }
  last = now
  pollPad(dt)
  // Keep the title score playing when browsing places and sound settings.
  if (titleAudio())
    sound.update(0, 0, true, dt, { menu: true })
  if (mode === 'replay') {
    if (statsVisible) stats.sample('replay', raw * 1000)
    showReplay(dt)
    return
  }
  if (mode === 'map') {
    fitForDraw()
    if (model.display) model.draw()
    else chart.draw(dt)
    return
  }
  let clearance, interval = 0, stepCost = 0
  const start = performance.now()
  daylight.update(mode === 'play' && !frozen ? dt : 0)
  if (mode === 'play' || mode === 'home') {
    const begin = performance.now()
    simulate(dt)
    const stepMs = performance.now() - begin
    if (statsVisible) stats.sample('simulation', stepMs)
    // Keep physics and input at full rate. Only defer the presentation,
    // moving the camera through the entire interval when it is drawn.
    if (mode === 'play') {
      accumulated += dt
      stepCost = performance.now() - start
      cpuWork += stepCost
      if (saver && now + 1 < nextPaint) return
      interval = presented ? now - presented : 0
      presented = now
      if (saver) nextPaint = (now - nextPaint > 30 ? now : nextPaint) + 1000 / 30
    }
    if (statsVisible) {
      stats.sample(mode === 'home' ? 'menu' : impact ? 'impact' : run.b?.air ? 'jump' : run.mode, interval || raw * 1000)
      if (interval > 0) {
        stats.sample('frame', interval)
        const { x, y } = scene.userData.size
        session.record(interval, run.start.name, run.b?.gear ?? (run.mode === 'air' ? 'Flight' : 'On foot'), saver, x, y)
      }
    }
    const listener = impact?.center ?? run
    const { x, y, z } = listener
    clearance = aboveLedges(x, y, z)
    if (mode === 'play') playSound(accumulated, listener, clearance)
    if (mode === 'play' && interval > 0 && interval < 10000) {
      fps += interval / 1000
      frames++
    }
    if (fps > 1.2) {
      if (statsVisible) {
        const { p50, p95, p99, stalls } = stats.report('frame')
        counter.textContent =
        profiles[tier][0] +
        '  ·  ' +
        Math.round(frames / fps) +
        ' FPS  ·  ' +
        canvas.width +
        ' × ' +
        canvas.height + '\n' +
        'ms  ' + Math.round(p50) + ' median  ·  ' + Math.round(p95) + ' p95  ·  ' +
        Math.round(p99) + ' p99  ·  ' + stalls + ' over 50' +
        (gpuMs ? '  ·  GPU ' + gpuMs.toFixed(1) : '')
      }
      fps = frames = 0
    }
  } else if (frozen) return
  else frozen = true
  const playing = mode === 'play'
  render(playing ? accumulated : dt, clearance)
  if (playing) {
    const cpu = cpuWork + performance.now() - start - stepCost
    const decision = pacing.sample({ interval, cpu, gpu: gpuMs || null, quality, saver })
    economy = decision.economy
    accumulated = cpuWork = 0
    setQuality(decision.quality)
  }
}
// Lets tools/play.mjs fly the real game without drawing every frame. Only
// `vite build --mode harness` includes this. The public build drops it, and
// tools/check-cloudflare.mjs stops a release that still contains it.
let daylight = null,
  mirrored = null,
  wilds = null,
  rail = null,
  aloft = null
function testControls() {
  const state = () => ({
    screen: mode,
    site: run.start.name,
    phase: run.mode,
    eye: camera.position.toArray(),
    ready: run.ready,
    x: run.x,
    y: run.y,
    z: run.z,
    kmh: run.speed * 3.6,
    clearance: aboveLedges(run.x, run.y, run.z),
    reason: run.reason,
    clock: elapsed,
    packed: run.touch ? [run.touch.fall, run.touch.pull, run.touch.stow] : null,
    landing: run.landing ?? null,
    airtime: run.f?.time ?? 0,
    climb: run.f?.vy ?? 0,
    tuck: run.f?.tuck ?? 0,
    stunt: run.f?.stunt || '',
    inverted: !!run.f?.inverted,
    canopy: run.f?.chute ?? 0,
    yaw: run.yaw,
    look: look.yaw,
    bank: run.f?.bank ?? 0,
    tilt: run.f?.tilt ?? 0,
    ahead: run.f?.speed ?? 0,
    arches: run.threaded.length,
    use: use?.label ?? null,
    house: resort?.homes.inside(run.x, run.y, run.z)?.i ?? null,
    ride: run.car ? { cabin: run.car.i + 1, stop: run.car.stop, door: run.car.door, height: run.y - floor(run.x, run.z) } : null,
    gates: course ? { next: course.i, made: course.made, points: course.points } : null,
    impact: impact ? impact.time : null,
    wetDepth: run.wetDepth,
    body: impact ? { x: impact.center.x, y: impact.center.y, z: impact.center.z, speed: impact.speed, settled: impact.finished, water: impact.water,
      height: impact.center.y - Math.max(impact.sea, impact.land.height(impact.center.x, impact.center.z)) } : null,
    bike: run.bike ? Object.fromEntries('auto canAuto speed route s air started progress offTrail pitch yaw lean skid brake front rear load wheelie stoppie trick trickPhase lastTrick landing jumps landTime score finished time surface line option'.split(' ').map(k => [k,run.bike[k]])) : null,
    board: run.b ? { autoCarve: !!run.b.autoCarve, lean: run.b.lean, gear: run.b.gear, switch: run.b.switch, revert: run.b.revert?.t ?? 0, railSpin: run.b.railSpin ?? 0, railLeft: run.b.rail ? run.b.rail.long - run.b.s : 0, grind: run.b.grind, press: run.b.press, load: run.b.load, grab: run.b.grab, pressure: run.b.pressure, air: run.b.air, spin: run.b.spin, cork: run.b.cork, axisTilt: run.b.axisTilt, flip: run.b.flip, rail: run.b.rail?.name ?? '', edge: run.b.edge, deep: run.b.deep, scrape: run.b.scrape, sink: run.b.sink } : null,
    chair: run.perch ? { s: run.perch.at?.s, L: run.perch.lift.L } : null,
    combo: combo ? { names: combo.names, points: combo.points } : null,
    recorded: tape.duration,
  })
  return {
    metrics: stats.all,
    downhill: index => place(levels('bike')[index].start),
    gear: choose.gear,
    snow: choose.snow,
    dressed: () => !run.snowy || pilot.dressed,
    mapReady: () => !corner || !corner.busy,
    refreshHud: () => { if (mode === 'play' && !impact) hud(aboveLedges(run.x, run.y, run.z)) },
    hour(kind) {
      daylight.set(kind)
      mirror.invalidate()
      adapted = 0
    },
    shove,
    state,
    setQuality,
    // A free camera for checking places the pilot is not.
    view(eye, look, fov = 62, time = elapsed) {
      fitForDraw()
      camera.position.set(...eye)
      camera.up.set(0, 1, 0)
      camera.lookAt(...look)
      camera.fov = fov
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      shadows.invalidate()
      const at = target.set(...eye).addScaledVector(camera.getWorldDirection(new T.Vector3()), 40)
      drawWorld(at.clone(), time, 0)
    },
    scene,
    cycle: () => run.cycle,
    sound,
    diorama: () => model?.display ? {
      pivot: model.pivot.toArray(), turn: model.turn, elevation: model.elevation,
      range: model.range, fingers: model.fingers.size, dirty: model.dirty,
    } : null,
    listen(dt = 1 / 60) {
      if (titleAudio()) sound.update(0, 0, true, dt, { menu: true })
      if (mode === 'play') playSound(dt, run, aboveLedges(run.x, run.y, run.z))
    },
    // The engine of the first train in sight at a time.
    train: (time) => {
      rail.move(time)
      return rail.rolling.find((o) => o.kind === 'engine') ?? {}
    },
    // Balloons, paragliders and rafts at a time.
    aloft: (time) => {
      aloft.place(time)
      return aloft.where()
    },
    traffic: (time = elapsed) => slopes.traffic?.(time),
    bikers: (time = elapsed) => resort.bikers(time),
    trail: (x, z) => resort.trail(x, z),
    walkers: () => wilds.walkers.map(({ x, y, z, yaw }) => ({ x, y, z, yaw })),
    cabins: () => resort.cabins.all.map(({ i, x, z, floor, door, stop, yaw }) => ({ i, x, z, floor, door, stop, yaw })),
    homes: () => resort.homes.homes.map(({ i, x, z, yaw, top, m, hw, hd, A, B, e, rise, doorZ, theme, side, name, roof }) => ({ i, x, z, yaw, top, m, hw, hd, A, B, e, rise, doorZ, theme, side, name, roof })),
    doors: () => resort.homes.doors.map(({ house, kind, at, y, open, want }) => ({ house: house.i, kind, at, y, open, want })),
    // Where a point of the world is on the page, in pixels.
    spot(p) {
      target.set(...p).project(camera)
      return [((target.x + 1) / 2) * innerWidth, ((1 - target.y) / 2) * innerHeight]
    },
    stations: () => resort.lift.stations.map(({ x, z, ground, yaw }) => ({ x, z, ground, yaw })),
    height: (x, z) => world.height(x, z),
    // The floor of a tunnel, where there is one.
    floorIn: (x, z) => world.surface(x, z, -Infinity),
    // What one frame costs: draw calls and triangles over every pass.
    settle: () => stream.settle(),
    detail: () => stream.report(),
    cost() {
      renderer.info.autoReset = false
      renderer.info.reset()
      drawWorld(pos, elapsed)
      const { calls, triangles } = renderer.info.render
      renderer.info.autoReset = true
      return { calls, triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }
    },
    race,
    go: (start) => place(start),
    gate: (k) => [course.gates[k].x, course.gates[k].z],
    lifts: () => slopes.lifts.map(({ x0, z0, x1, z1, ux, uz, L }) => ({ x0, z0, x1, z1, ux, uz, L })),
    park: () => ({ jumps: park.pieces.filter((p) => p.jump && !p.big).map((p) => ({ size: p.size, x: p.x, z: p.z })), at: (s, u) => park.park(s, u) }),
    parkAt: (s, u) => park.park(s, u),
    // A reproducible run-in to a face, then ordinary flight and contact.
    approach({ x, y, z, yaw, speed, vy = 0 }) {
      run.moveTo({ x, z, yaw })
      run.fallIn(0)
      Object.assign(run, { y, speed: Math.hypot(speed, vy) })
      Object.assign(run.f, { yaw, speed, vy, time: 3, flight: 1, spread: 1, pitch: 0 })
      eyeLevel = y
    },
    branches: () => [...forest.brush.sample(elapsed).values()],
    // Put him on the board somewhere, moving.
    board({ x, z, yaw, speed = 0, switched = false }) {
      kit.reset()
      kit.track.clear()
      run.moveTo({ x, z, yaw })
      run.speed = 0
      run.strapIn()
      if (switched) {
        run.b.switch = true
        run.sole.yaw = run.yaw = yaw + Math.PI
      }
      run.b.vx = Math.sin(yaw) * speed
      run.b.vz = -Math.cos(yaw) * speed
      run.ride.normal(run.b, x, z)
      run.b.vy = -(run.b.nx * run.b.vx + run.b.nz * run.b.vz) / run.b.ny
      eyeLevel = run.y
    },
    load(on) {
      jumpTouch = on ? -1 : null
    },
    tilt(way) {
      tiltDrag.clear()
      tiltDrag.value = clamp(way, -1, 1)
    },
    grab(on) {
      stuntTouch = on ? -1 : null
    },
    move(to) {
      Object.assign(run, to)
    },
    // Hold the stick anywhere between centre and full, like a thumb would.
    stick(x, y) {
      sx = x
      sy = y
    },
    hold(on) {
      held = on
      last = performance.now()
    },
    // Step at 60 Hz with whatever keys or touches are held. Stops early when
    // `until` accepts the state, or when a menu or result screen opens.
    advance(seconds, until) {
      const dt = 1 / 60
      for (let i = Math.round(seconds / dt); i > 0; i--) {
        if (mode !== 'play' && mode !== 'home') break
        simulate(dt)
        for (const s of sights) s.move?.(elapsed)
        if (!impact) follow(dt)
        if (until?.(state())) break
      }
      return state()
    },
    // One ordinary frame, without settling anything first.
    step(liveScenery = false) {
      const wasHeld = held
      if (liveScenery) held = false
      try { render(0) } finally { held = wasHeld }
    },
    draw() {
      shadows.invalidate()
      fitForDraw()
      if (mode === 'map') model.display ? model.draw(true) : chart.draw(1)
      else if (mode === 'replay') {
        player.redraw()
        showReplay(0)
      } else render(impact ? 1 : 0)
    },
  }
}
// Reflections for the visor and shell come from the same sky.
function skyReflections(renderer, map) {
  const room = new T.Scene()
  addSky(room, map)
  // Without ground under it, everything glossy would look lit from below.
  const land = new T.Mesh(new T.CircleGeometry(60, 48), new T.MeshBasicMaterial({ color: 0x9a9c98, fog: false }))
  land.rotation.x = -Math.PI / 2
  land.position.y = -0.8
  room.add(land)
  const maker = new T.PMREMGenerator(renderer)
  const { texture } = maker.fromScene(room, 0, 0.1, 100)
  maker.dispose()
  return texture
}
const openingMenu = new AbortController()
async function start() {
  reportLoad(5, 'Starting graphics')
  renderer = new T.WebGLRenderer({
    canvas,
    antialias: tier === 1,
    powerPreference: 'high-performance',
    alpha: false,
  })
  // Context loss can occur when a mobile browser backgrounds the tab or
  // evicts render targets. Pause flight immediately and rebuild all passes.
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    lost = true
    gpu = null
    gpuMs = 0
    silenceGame()
    pause()
    $('loading').hidden = false
    $('progress').textContent = 'Restoring graphics'
    $('recover').hidden = false
  })
  canvas.addEventListener('webglcontextrestored', () => {
    // Nothing is left to restore it from.
    if (thrift.on) return location.reload()
    lost = false
    frozen = false
    pacing.reset()
    quality = 0.72
    resizePending = true
    refreshModel()
    shadows?.invalidate()
    player.redraw()
    last = performance.now()
    $('recover').hidden = true
    if (mode === 'loading') $('progress').textContent = 'Loading the mountain'
    $('loading').hidden = mode !== 'loading'
  })
  const attachClock = () => {
    gpu = gpuClock(renderer.getContext(), ms => {
      gpuMs = gpuMs ? gpuMs * .8 + ms * .2 : ms
      if (statsVisible) stats.sample('gpu', ms)
    })
  }
  attachClock()
  canvas.addEventListener('webglcontextrestored', attachClock)
  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    const reason =
      gl.getShaderInfoLog(vs) + ' ' + gl.getShaderInfoLog(fs) + ' ' + gl.getProgramInfoLog(program)
    console.error(reason)
    throw Error('Shader error ' + reason)
  }
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.7
  scene = new T.Scene()
  scene.background = new T.Color(0x9db4cc)
  // Any fog object switches the haze in air.js on for built-in materials.
  scene.fog = new T.FogExp2(0x9db4cc, 0.00001)
  airOnMaterials()
  camera = new T.PerspectiveCamera(65, 1, 0.125, 42000)
  fitForDraw()
  addEventListener('resize', () => {
    resizePending = true
    refreshModel()
    player.redraw()
    frozen = false
  })
  lens = optics(renderer, scene, camera, tier)
  skylight = new T.HemisphereLight(0xcfe2ff, 0x8f8668, tier ? 1.1 : 2.1)
  sunlight = new T.DirectionalLight(0xffe9cc, 3.3)
  sunlight.position.copy(sun)
  // Follows him from house to house and is out everywhere else.
  hearth = new T.PointLight(0xffb070, 0, 12, 1.4)
  scene.add(skylight, sunlight, hearth)
  for (const l of [skylight, sunlight, hearth]) l.layers.enable(MIRRORED)
  reportLoad(8, 'Loading the fjord')
  const loading = Promise.all([createPilot(tier), loadOutfit(tier)])
  mist = createSplash(tier < 2)
  scene.add(mist)
  // Preload physics in parallel so the large WASM module never stalls an exit.
  const physics = import('./impact.js').catch(e => {
    console.warn('Impact effects unavailable', e)
    return null
  })
  // Four survey files and fourteen textures arrive in parallel. Count
  // each as it finishes, preserving the low-memory texture handoff.
  let parts = 0
  const loaded = (item, count = 1) => {
    if (parts >= 18) return item
    parts = Math.min(18, parts + count)
    reportLoad(8 + 2 * parts)
    return item
  }
  // Observe all three loaders together. A missing high-detail rig may
  // fail well before the larger terrain requests have settled.
  const opening = Promise.all([
    openWorld(name => read(name).then(loaded), tier),
    loadMaps(tier, (texture, count) => loaded(handOver(renderer, texture), count), renderer),
    loading,
  ])
  const later = sceneryReader(navigator.connection, openingMenu.signal)
  const site = Number(presetURL.searchParams.get('site'))
  const descent = presetURL.searchParams.has('bike') && levels('bike')[Number(presetURL.searchParams.get('bike'))]?.start
  const initial = descent || starts[site]
  const wantSnow = () => {
    if (earlyChoice() === 'board' || initial?.board ||
        (initial?.foot && !initial.car && frostland(initial.x, initial.z) > .5)) warmWinter(tier)
    else clearWinter()
  }
  wantSnow()
  $('earlyMenu').addEventListener('click', wantSnow, { signal: openingMenu.signal })
  const [survey, maps, [rig, prints]] = await opening
  world = survey
  atlas = maps
  maps.survey = surveyMaps(world)
  air.lightMap.value = maps.light
  air.farLight.value = maps.farLight
  air.horizon.value = maps.horizon
  air.drift.value = driftMap()
  probe = maps.light.probe
  reportLoad(46, 'Raising the mountain')
  await next()
  reportLoad(50)
  pilot = rig
  debris = createDebris(scene, world)
  lights = gateLights(scene)
  party = festivities(scene, (x, z) => world.height(x, z), tier === 0)
  shadow = pilotShadow(renderer, pilot, world)
  shadows = cascades(renderer, scene, tier, shadow.uniforms)
  dome = addSky(scene, maps.sky)
  daylight = new Daylight(renderer, maps, { low: tier === 0, lamps, changed: relit })
  const reflections = (mirrored = skyReflections(renderer, maps.sky))
  if (tier) scene.environment = reflections
  scene.environmentIntensity = 0.62
  reportLoad(52, 'Lighting the valley')
  await next()
  ground = addGround(scene, renderer, world, maps, shadows)
  footWake = createWake(scene, tier)
  addWater(scene, world, maps, maps.sky, undefined, undefined, footWake)
  reportLoad(55)
  await next()
  const crags = await addCrags(scene, world, maps, shadows, later, stream)
  sights.push(crags)
  reportLoad(59)
  await next()
  sights.push((ice = addIce(scene, world, maps, shadows, stream)))
  // Separate network transfer from WASM allocation. Ice and the rock
  // occupancy field have released their uncompressed authoring buffers.
  const ready = physics.then(async m => {
    if (!m) return
    await m.preparePhysics()
    Impact = m.Impact
    milestone('impact ready')
  }).catch(e => console.warn('Impact effects unavailable', e))
  // Show only completed batches, once per percentage point.
  const progress = (base, span) => {
    let last = base
    return fraction => {
      const percent = base + Math.floor(fraction * span)
      if (percent > last) reportLoad(last = percent)
    }
  }
  reportLoad(62, 'Building the resort')
  await next()
  sights.push((resort = await addResort(scene, world, maps, shadows, progress(62, 5))))
  resort.homes.onReady = refreshModel
  reportLoad(67)
  await next()
  park = planPark(resort.places, world.base)
  park.loose = snowOf(resort.places, world, maps.ways.groom)
  const [people, table] = await Promise.all([later('riders.bin').then(gunzip), later('riders.json')])
  sights.push((slopes = await addSlopes(scene, world, resort, shadows, ice, { park, drawn: ground.drawn, progress: progress(67, 5), crew: unpack(people, JSON.parse(new TextDecoder().decode(table)), park) })))
  reportLoad(72)
  await next()
  const brooks = [addStream(scene, world, resort.places.stream, undefined, footWake)]
  const red = [resort.places.river, ...resort.places.creeks]
  brooks.push(addStream(scene, world, red, [0.02, 0.105, 0.1], footWake))
  brooks.push(addStream(scene, world, resort.places.melt, [0.03, 0.13, 0.17], footWake))
  reportLoad(74, 'Following the rivers')
  await next()
  const river = addRivers(scene, world, resort.places.high.creeks, crags.all, footWake)
  brooks.push(river)
  const lakes = lakesOf(resort.places)
  mirror = addMirror(renderer, scene, tier, (camera, on) => {
    ground.reflection(camera, on)
    dome(camera)
    forest?.mirrored(on, camera.position)
  })
  mirror.lakes = lakes
  addWater(scene, world, maps, maps.sky, lakes, mirror, footWake)
  // Only what hides the far stretches: the plans themselves can go.
  for (const { update } of brooks) sights.push({ update })
  world.cover = maps.cover.probe
  world.water = waterLevels(resort.places)
  world.river = river.surface
  hearWater = waterside(brooks)
  world.wadeLevel = (x, z) => Math.max(world.river(x, z, true), hearWater.surface(x, z))
  world.soil = soilProbe(maps, air.drift.value)
  sights.push(addLitter(scene, world, maps, shadows, () => economy))
  sights.push(addTurf(scene, world, maps, shadows, () => economy))
  sights.push(addDesert(scene, world, maps, shadows, red.flat()))
  reportLoad(76)
  await next()
  sights.push(addAlpine(scene, world, maps, shadows, resort.places.high))
  sights.push((wilds = addBackcountry(scene, world, maps, shadows, resort)))
  sights.push(addValley(scene, world, resort))
  reportLoad(78)
  await next()
  sights.push((rail = addRailway(scene, world, shadows, resort, [300, 380, 460, 460][tier])))
  planAloft(resort.built)
  sights.push((aloft = addAloft(scene, resort, river)))
  reportLoad(82, 'Planting the forest')
  await next()
  sights.push((forest = await addForest(scene, world, maps, shadows, later, ground.bounds, progress(82, 7))))
  reportLoad(89)
  await next()
  // Last, because the room it needs would only be in the way until now.
  sights.push(addWalls(scene, world, shadows, sights[0], tier))
  reportLoad(92, 'Preparing the exit')
  await next()
  await ready
  reportLoad(95)
  await next()
  scene.add(pilot.root)
  // Whoever stands on the shore stands in the lake as well.
  pilot.root.traverse((o) => o.isMesh && o.layers.isEnabled(0) && o.layers.enable(MIRRORED))
  pilot.wear(tailor(prints, maps, maps.sky, reflections, tier))
  const rocks = sights[0]
  const travel = (x, y, z) => sights.some(s => s === resort ? s.offLift(x, y, z) : s.collide?.(x, y, z))
  travel.sweep = resort.sweep
  travel.flyby = resort.flyby
  arches = rocks.arches.length
  run = new Run(world, travel, rocks.thread)
  liftContact = new LiftContact(resort.lift)
  snag = snaggedWing(scene)
  floor.ceiling = world.cameraCeiling
  run.gear = preference('gear', 'board') === 'ski' ? 'ski' : 'board'
  run.deck = (x, z, feet) => resort.level(x, z, feet)
  run.trail = resort.trail
  run.ride = new Ride({
    ground: (x, z) => Math.max(0, park.top(x, z)),
    ceiling: park.top.ceiling,
    powder: (x, z) => (air.fresh.value > 0 && park.over(x, z) < 0.03 ? park.loose.fresh(x, z) : park.loose(x, z)),
    park,
    blocked: travel,
  })
  // Snow under a roof is smooth, and so is what is drawn there.
  const snowline = (x, z) => (world.hollows.depth(x, z) > 0 ? world.height(x, z) : ground.drawn(x, z))
  run.ripple = (x, z) => snowline(x, z) - world.base(x, z)
  kit = addKit(scene, resort.skins, { park, dust: slopes.dust, ink: slopes.ink }, snowline, tier < 1)
  shadow.add(kit.shades)
  book = runBook(resort.places, world.height, resort.lift.up.map((t) => [t.x, t.z]))
  controls()
  openingMenu.abort()
  if (descent || inPark(starts[site])) step = 'ready'
  place(descent || (starts[site] ? site : 0), true)
  // place() selects Home. Keep the loader above it until the first frame.
  $('loading').hidden = false
  if (run.snowy || earlyChoice() === 'board') await Promise.race([snowGear(), new Promise((r) => setTimeout(r, 6000))])
  clearWinter()
  reportLoad(98, 'Drawing the first view')
  await next()
  render(0)
  reportLoad(100, 'Ready')
  await next()
  $('loading').hidden = !lost
  const chosen = earlyChoice()
  if (chosen) $('launch').querySelector('[data-activity="' + chosen + '"]')?.click()
  $('earlyMenu').hidden = true
  milestone('first view')
  // The small map remains independent. Warm tools after the first view on
  // unmetered connections, including in the deterministic play harness.
  if (!navigator.connection?.saveData) {
    const warm = () => {
      if (document.hidden) return
      loadAtlas().catch(() => {})
      loadEditor().catch(() => {})
    }
    if (held) await Promise.allSettled([loadAtlas(), loadEditor()])
    else if (window.requestIdleCallback) requestIdleCallback(warm, { timeout: 4000 })
    else setTimeout(warm, 1500)
  }
  opened()
  last = performance.now()
  requestAnimationFrame(loop)
  if (preference('time', 'day') !== 'day') choose.time(preference('time', 'day'))
  choose.snow(preference('snow', 'groomed'))
  choose.safe(preference('safe', '0') === '1')
  if (import.meta.env.MODE === 'harness') window.fallLineTest = testControls()
}
$('recover').onclick = () => {
  presetURL.searchParams.set('detail', 0)
  location.replace(presetURL.href)
}
start().catch(async (err) => {
  openingMenu.abort()
  clearWinter()
  opened()
  // A captive hotspot may claim to be online while denying every extra
  // file. Retry a verified Low installation once, without saving Low as
  // the player's preference. ImageLoader rejects with an Event, not Error.
  const assetFailure = err?.type === 'error' || err instanceof SyntaxError || /(Missing|fetch|network|load)/i.test(err?.message)
  if (tier && assetFailure && !/WebGL/i.test(err?.message) && supported() && navigator.serviceWorker.controller) {
    const { ready } = await saved().catch(() => ({}))
    if (ready?.pack === 'low') {
      $('progress').textContent = 'Opening saved graphics'
      presetURL.searchParams.set('savedLow', '1')
      return location.replace(presetURL.href)
    }
  }
  console.error(err)
  $('home').hidden = true
  document.querySelector('.tools').hidden = true
  $('loading').hidden = false
  const message = err?.message || 'Check your connection or your offline download.'
  $('progress').textContent = message.includes('WebGL')
    ? 'WebGL 2 is required. Enable hardware acceleration or open in Safari or Chrome.'
    : 'Unable to load the game. ' + message
  if (tier && !message.includes('WebGL') && /(Missing|fetch|network|load)/i.test(message)) {
    $('progress').textContent = 'Could not load this picture quality. Try Low or check your connection.'
  }
  $('recover').hidden = false
})
