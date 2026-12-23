import './style.css'
import { Orbit, Pad, chase, canopyFocus } from './view.js'
import { optics } from './finish.js'
import { dress } from './surfaces.js'
import { cascades, shade } from './cascades.js'
import { createDebris } from './debris.js'
import { FlightTape } from './replay.js'
import { playback } from './player.js'
import { pilotShadow } from './shadow.js'
import * as T from 'three'
import { openWorld, starts, sections, field, clamp, mix, smooth, SPAN, X0, Z0 } from './world.js'
import { read, loadMaps, lightProbe } from './assets.js'
import { uniforms as air, glsl as airGLSL, driftMap, airOnMaterials, sun } from './air.js'
import { addSky } from './sky.js'
import { addGround, surveyMaps } from './ground.js'
import { addWater } from './water.js'
import { addForest } from './forest.js'
import { addCrags } from './crags.js'
import { addResort } from './resort.js'
import { addStream } from './stream.js'
import { addTurf } from './turf.js'
import { createPilot } from './pilot.js'
import { MAX_BANK, bodyPitch, bodyRoll, stuntReady } from './flight.js'
import { Run } from './run.js'
import { Sound } from './audio.js'

const $ = (id) => document.getElementById(id)
const stage = $('stage'),
  canvas = $('view')
const touch = navigator.maxTouchPoints > 0 || matchMedia('(pointer:coarse)').matches
const look = new Orbit(),
  padState = new Pad()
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
const tier = Number.isInteger(requested) && profiles[requested] ? requested : 1
let lens,
  shadows,
  statsVisible = preference('perf', '0') === '1'
const counter = $('counter')
counter.hidden = !statsVisible
function togglePerf() {
  statsVisible = !statsVisible
  counter.hidden = !statsVisible
  save('perf', +statsVisible)
}
const sound = new Sound()
const tape = new FlightTape()
let replayFrom,
  shadow,
  debris,
  lost = false
const player = playback(tape, sound, closeReplay)
const floor = (x, z) => run.floor(x, z)
// Everything placed on the mountain answers the same questions.
const sights = []
const blocked = (x, y, z) => sights.some((s) => s.collide?.(x, y, z))
const rockContact = (x, y, z) => sights.some((s) => s.solid?.(x, y, z))
const aboveLedges = (x, y, z) =>
  Math.max(
    0,
    y - 0.96 - sights.reduce((top, s) => Math.max(top, s.floor?.(x, y, z) ?? -1), floor(x, z)),
  )
const fmt = (n) => Math.round(n).toLocaleString('en-US')
const next = () => new Promise((done) => requestAnimationFrame(done))
const keys = new Set()
let resort,
  arches = 0
let run, renderer, camera, scene, pilot, world, ground, dome, sunlight, skylight, probe
let impact = null,
  Impact = null,
  thudAt = 0
const impactEye = new T.Vector3()
const startEye = new T.Vector3()
const mist = new T.Group()
let stuntTouch = null
let mode = 'loading',
  elapsed = 0,
  head = false,
  mouse = null,
  stick = null,
  sx = 0,
  sy = 0
let last = 0,
  acc = 0,
  zoom = 0,
  controlTime = 0,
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
function resize() {
  const w = Math.max(1, canvas.clientWidth),
    h = Math.max(1, canvas.clientHeight)
  camera.aspect = w / h
  stage.classList.toggle('compact', w < 530)
  const d = Math.min(
    cap,
    devicePixelRatio,
    Math.sqrt([920000, 1500000, 2450000, 4640000][tier] / (w * h)),
  )
  renderer.setPixelRatio(Math.max(0.5, quality * d))
  renderer.setSize(w, h, false)
  lens?.resize()
  if (scene) renderer.getDrawingBufferSize((scene.userData.size ??= new T.Vector2()))
  camera.updateProjectionMatrix()
}
function clear() {
  keys.clear()
  stuntTouch = null
  $('stunt').classList.remove('held')
  sx = sy = 0
  stick = mouse = null
  $('stick').firstElementChild.style.transform = ''
}
function screen(name) {
  mode = stage.dataset.screen = name
  clear()
  $('home').hidden = name !== 'home'
  $('replay').hidden = name !== 'replay'
  $('hud').hidden = name !== 'play' || !!impact
  $('skip').hidden = name !== 'play' || !impact
  $('overlay').hidden = !['pause', 'select', 'result', 'graphics'].includes(name)
  document.querySelector('.tools').hidden = name !== 'home' && name !== 'play'
  $('settings').hidden = name !== 'home'
  $('menu').hidden = name !== 'play'
  $('cam').hidden = name !== 'play' || !!impact
  $('loading').hidden = !lost
  frozen = false
}
function place(i = run.index, home = false) {
  sound.update(0, 0, false, 0)
  tape.reset()
  acc = 0
  impact?.dispose()
  impact = null
  mist.visible = false
  run.reset(i, home)
  cheered = alarm = 0
  $('thread').classList.remove('show')
  screen(home ? 'home' : 'play')
  if (!home) sound.start()
  head = false
  look.reset()
  zoom = 0
  controlTime = elapsed
  $('current').textContent = $('viewpoint').textContent = starts[i].name
  $('elevation').textContent = fmt(run.y) + ' m'
  currentHelp = ''
}
const rows = (data) =>
  data.map(([k, v]) => '<div class="row"><span>' + k + '</span><span>' + v + '</span></div>').join('')
function dialog(name, kicker, title, html, actions) {
  screen(name)
  $('kicker').textContent = kicker
  $('headline').textContent = title
  $('details').innerHTML = html
  $('buttons').replaceChildren()
  $('back').hidden = name === 'result'
  actions.forEach(([text, cb], i) => {
    const b = document.createElement('button')
    b.textContent = text
    b.className = i ? 'soft' : 'hot'
    b.onclick = () => cb()
    $('buttons').append(b)
  })
  sound.update(0, 0, false, 0)
}
function graphics() {
  overlayOrigin = mode
  let pending = tier
  dialog(
    'graphics',
    'Settings',
    'Graphics',
    profiles
      .map(
        ([name, desc], i) =>
          '<button data-tier="' +
          i +
          '"><span>' +
          name +
          '<small>' +
          desc +
          '</small></span><span class="tick"></span></button>',
      )
      .join('') +
      '<button id="perf">Frame rate <span></span></button><small id="reloadNote"></small>',
    [
      [
        'Done',
        () => {
          if (tier === pending) {
            back()
            return
          }
          save('tier', pending)
          presetURL.searchParams.set('detail', pending)
          presetURL.searchParams.set('site', run.index)
          location.replace(presetURL.href)
        },
      ],
      ['Cancel', back],
    ],
  )
  function refresh() {
    document.querySelectorAll('[data-tier]').forEach((b, i) => {
      b.classList.toggle('selected', i === pending)
      b.setAttribute('aria-pressed', i === pending)
      b.lastElementChild.textContent = i === pending ? '✓' : ''
      b.onclick = () => {
        pending = i
        refresh()
      }
    })
    $('perf').lastElementChild.textContent = statsVisible ? 'On' : 'Off'
    $('buttons').firstElementChild.textContent = pending === tier ? 'Done' : 'Apply & reload'
    $('reloadNote').textContent =
      pending === tier
        ? 'Resolution adjusts to maintain frame rate.'
        : overlayOrigin === 'home'
          ? 'Loads this mountain with the new settings.'
          : 'Reloading ends this flight and clears its replay.'
  }
  $('perf').onclick = () => {
    togglePerf()
    refresh()
  }
  refresh()
}
function select() {
  overlayOrigin = mode
  dialog(
    'select',
    'Langeggen',
    'Where to start',
    starts
      .map(
        (s, i) =>
          '<button data-site="' +
          i +
          '" class="' +
          (i === run.index ? 'selected' : '') +
          '"><span>' +
          s.name +
          '<small>' +
          s.route +
          '</small></span><span>' +
          fmt(s.altitude ?? world.height(s.x, s.z)) +
          ' m</span></button>',
      )
      .join('') +
      '<p class="soon">More of the mountain, coming later</p>' +
      sections
        .map(
          (s) =>
            '<button disabled class="locked"><span>' +
            s.name +
            '<small>' +
            s.place +
            '</small></span><svg><use href="#lock" /></svg></button>',
        )
        .join(''),
    [],
  )
  document
    .querySelectorAll('[data-site]')
    .forEach((b) => (b.onclick = () => place(+b.dataset.site, overlayOrigin === 'home')))
}
function startReplay() {
  if (!tape.duration) return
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
      mist.position.set(tape.splash.x, 0.035, tape.splash.z)
      mist.userData.start = tape.splash.t - tape.contact
    }
  } else mist.visible = false
  if (replayFrom === 'result') result()
  else {
    screen('play')
    pause()
  }
}
function replayButton() {
  return tape.duration > 0 ? [['Watch replay', startReplay]] : []
}
function pause() {
  if (mode === 'replay') {
    player.pause()
    return
  }
  if (mode !== 'play') return
  const canopy = !!run.f?.opening
  dialog(
    'pause',
    starts[run.index].name,
    'Paused',
    rows(
      padState.connected
        ? [
            ['Move / look', 'Left / right stick'],
            ['Jump / canopy', 'A'],
            ['View / center', 'Y / R3'],
            ['Hold bumper + ← →', 'Barrel roll'],
            ['Bumper + ↓', canopy ? 'Backflip' : 'Invert / recover'],
            ['Bumper + ↑', canopy ? 'Front flip' : 'Tornado dive'],
          ]
        : touch
          ? [
              ['Walk or fly', 'Left stick'],
              ['Look around', 'Drag the view'],
              [canopy ? 'Dive / flare' : 'Tuck / pull up', 'Stick up / down'],
              ['Jump / canopy', 'Orange button'],
              ['Hold Stunt + ← →', 'Barrel roll'],
              ['Stunt + ↓', canopy ? 'Backflip' : 'Invert / recover'],
              ['Stunt + ↑', canopy ? 'Front flip' : 'Tornado dive'],
            ]
          : [
              ['Move / turn', 'W S / A D'],
              ['Sprint / look', 'Shift / drag'],
              [canopy ? 'Dive / flare' : 'Tuck / pull up', 'W / S'],
              ['Jump / canopy', 'Space'],
              ['View / center / restart', 'C / F / R'],
              ['Shift + A or D', 'Barrel roll'],
              ['Shift + S', canopy ? 'Backflip' : 'Invert / recover'],
              ['Shift + W', canopy ? 'Front flip' : 'Tornado dive'],
            ],
    ),
    [
      ['Resume', resume],
      ...replayButton(),
      ['Restart', () => place()],
      ['Change start', select],
      ['Graphics', graphics],
    ],
  )
}
function resume() {
  sound.start()
  screen('play')
  last = performance.now()
}
function back() {
  if (mode === 'select' || mode === 'graphics') {
    if (overlayOrigin === 'pause') {
      screen('play')
      pause()
    } else if (overlayOrigin === 'result') result()
    else screen('home')
  } else if (mode === 'pause') resume()
}
function result() {
  const safe = run.mode === 'landed',
    peak = fmt(run.max) + ' km/h'
  let best = 0
  try {
    const id = 'fall-line.best.' + run.index
    best = Number(localStorage.getItem(id)) || 0
    if (safe && run.distance > best) {
      best = run.distance
      localStorage.setItem(id, String(best))
    }
  } catch {}
  const data = [
    ['Flight time', run.f.time.toFixed(1) + ' s'],
    ['Distance', fmt(run.distance) + ' m'],
    ['Top speed', peak],
  ]
  if (run.bestClimb >= 1) data.push(['Biggest climb', '+' + fmt(run.bestClimb) + ' m'])
  if (safe) data.push(['Best landed distance', fmt(best) + ' m'])
  if (run.threaded.length)
    data.push(['Arches threaded', run.threaded.length + ' of ' + arches])
  const actions = [['Fly again', () => place()], ...replayButton(), ['Change start', select]]
  if (safe)
    actions.push([
      'Explore on foot',
      () => {
        tape.reset()
        run.explore()
        currentHelp = ''
        look.reset()
        controlTime = elapsed
        resume()
      },
    ])
  actions.push(['Main menu', () => place(run.index, true)])
  dialog('result', starts[run.index].name, run.reason, rows(data), actions)
}
function action() {
  if (mode === 'home') {
    place()
    return
  }
  if (mode === 'result') {
    place()
    return
  }
  if (mode !== 'play') return
  if (impact) {
    place()
    return
  }
  if (ride) {
    takeLift(ride)
    return
  }
  if (run.action()) {
    controlTime = elapsed
    // Preserve the held stick and the free-look angles during the leap.
    if (!run.f.opening) {
      tape.reset(elapsed)
      tape.record(run, true)
    }
    sound.event(run.f.opening ? 'deploy' : 'jump')
  }
}
// On foot, any lift station carries you one stop up.
let ride = null
function liftNearby() {
  if (run.mode !== 'walk' || !run.exploring || run.ready) return null
  return resort?.stop(run.x, run.z) ?? null
}
function takeLift(stop) {
  ride = null
  const veil = $('veil')
  veil.classList.add('drawn')
  clear()
  setTimeout(() => {
    if (mode === 'play') {
      run.moveTo(stop.to)
      look.reset()
      controlTime = elapsed
      currentHelp = ''
    }
    veil.classList.remove('drawn')
  }, held ? 0 : 420)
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
  padState.read(active)
  if (!active) return
  const p = padState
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
    look.drag(dx, dy)
    if (p.pressed(11)) look.center()
    if (p.pressed(0)) action()
    if (p.pressed(9)) pause()
    if (p.pressed(3)) switchCam()
  } else {
    if (!p.down) return
    const buttons = Array.from(
      document.querySelectorAll(mode === 'home' ? '#home button,.tools button' : '#overlay button'),
    ).filter((b) => !b.hidden && b.offsetHeight)
    if (p.pressed(12) || p.pressed(13) || p.pressed(14) || p.pressed(15)) {
      const delta = p.pressed(12) || p.pressed(14) ? -1 : 1
      const i = buttons.indexOf(document.activeElement)
      buttons[i < 0 ? 0 : (i + delta + buttons.length) % buttons.length]?.focus()
    }
    if (p.pressed(1) || p.pressed(9)) back()
    if (p.pressed(0)) {
      if (buttons.includes(document.activeElement)) document.activeElement.click()
      else if (mode === 'pause') resume()
      else if (mode === 'select' || mode === 'graphics') buttons.find((b) => b.id !== 'back')?.click()
      else action()
    }
  }
}
function controls() {
  stage.classList.toggle('touchDevice', touch)
  stage.classList.toggle('compact', canvas.clientWidth < 530)
  $('enter').onclick = $('skip').onclick = () => place()
  $('choose').onclick = select
  $('settings').onclick = graphics
  $('back').onclick = back
  $('menu').onclick = pause
  $('cam').onclick = switchCam
  $('sound').onclick = () => {
    sound.enabled = !sound.enabled
    if (sound.enabled) sound.start()
    $('sound')
      .querySelector('use')
      .setAttribute('href', sound.enabled ? '#volume' : '#quiet')
    $('sound').setAttribute('aria-pressed', sound.enabled)
  }
  $('full').hidden = !document.fullscreenEnabled
  $('full').onclick = () => {
    ;(document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen()).catch(
      () => {},
    )
  }
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
    const k = e.code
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
    if (k === 'KeyF' && mode === 'play') look.center()
    if (k === 'KeyC' && mode === 'play') switchCam()
    if (k === 'Space' || k === 'Enter') {
      action()
      return
    }
    keys.add(k)
  })
  addEventListener('keyup', (e) => keys.delete(e.code))
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  addEventListener('blur', () => {
    clear()
    if (!document.fullscreenElement) pause()
  })
  window.addEventListener('contextmenu', (e) => e.preventDefault())
  const pad = $('stick')
  function move(e) {
    const box = pad.getBoundingClientRect()
    const x = (e.clientX - box.left - box.width / 2) / (0.34 * box.width),
      y = (e.clientY - box.top - box.height / 2) / (0.34 * box.height)
    const len = Math.max(1, Math.hypot(x, y))
    sx = Math.abs(x / len) < 0.13 ? 0 : x / len
    sy = Math.abs(y / len) < 0.11 ? 0 : -y / len
    pad.firstElementChild.style.transform =
      'translate(' + (x / len) * box.width * 0.28 + 'px,' + (y / len) * box.width * 0.28 + 'px)'
  }
  pad.onpointerdown = (e) => {
    stick = e.pointerId
    pad.setPointerCapture(stick)
    move(e)
  }
  pad.onpointermove = (e) => {
    if (e.pointerId === stick) move(e)
  }
  pad.onlostpointercapture = () => {
    stick = null
    sx = sy = 0
    pad.firstElementChild.style.transform = ''
  }
  $('jump').onclick = action
  const trick = $('stunt')
  trick.onpointerdown = (e) => {
    e.preventDefault()
    stuntTouch = e.pointerId
    trick.setPointerCapture(e.pointerId)
    trick.classList.add('held')
  }
  trick.onpointercancel =
    trick.onlostpointercapture =
    trick.onpointerup =
      (e) => {
        if (e.pointerId !== stuntTouch) return
        stuntTouch = null
        trick.classList.remove('held')
      }
  let lastTap = 0,
    tapX,
    tapY
  canvas.onpointerdown = (e) => {
    if (mode !== 'play' && mode !== 'replay') return
    if (
      mode === 'play' &&
      e.timeStamp - lastTap < 310 &&
      Math.hypot(e.clientX - tapX, e.clientY - tapY) < 20
    )
      look.center()
    lastTap = e.timeStamp
    tapX = e.clientX
    tapY = e.clientY
    mouse = { id: e.pointerId, x: e.clientX, y: e.clientY }
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    if (mouse?.id !== e.pointerId) return
    if (Math.hypot(e.clientX - tapX, e.clientY - tapY) > 7) lastTap = -Infinity
    const gain = e.pointerType === 'touch' ? 0.008 : 0.005
    const dx = (e.clientX - mouse.x) * gain,
      dy = (e.clientY - mouse.y) * gain
    if (mode === 'replay') player.rotate(dx, dy)
    else look.drag(dx, dy)
    mouse.x = e.clientX
    mouse.y = e.clientY
  }
  canvas.onlostpointercapture = () => {
    mouse = null
  }
}
function observeImpact(dt) {
  // Hold at the waterline as the pilot submerges. Looking below an opaque
  // surface would send the ground avoidance camera straight up.
  const point = target.copy(impact.center)
  if (impact.water) point.y = Math.max(0.28, point.y)
  const u = smooth(0, 0.55, impact.age)
  const yaw = run.yaw + 0.86 + 0.24 * smooth(0, 3.2, impact.age)
  const back = 4.3 + Math.min(2.2, impact.speed * 0.046) + Math.max(0, 1 - camera.aspect)
  impactEye.set(-Math.sin(yaw) * back, 2.16 + 0.5 * u, Math.cos(yaw) * back)
  impactEye.lerpVectors(startEye, impactEye, u).add(point)
  // Keep the observer on the visible side of the cliff on glancing impacts.
  for (let k = 1; k <= 7; k++) {
    const t = k / 7
    const g = run.floor(mix(point.x, impactEye.x, t), mix(point.z, impactEye.z, t))
    impactEye.y = Math.max(impactEye.y, point.y + (g + 0.28 - point.y) / t)
  }
  camera.position.copy(impactEye)
  camera.fov = mix(camera.fov, 58 + 9 * Math.max(0, 1 - camera.aspect), 1 - Math.exp(-4 * dt))
  camera.updateProjectionMatrix()
  camera.lookAt(point)
  camera.updateMatrixWorld()
  if (mist.visible) animateSplash(impact.time - mist.userData.start)
  drawWorld(point, elapsed)
}
// Water thrown up by a landing: soft droplets in a crown and a jet, over a
// spreading ring of foam. Everything follows from its age, so replays match.
const DROPS = 520
function createSplash() {
  const g = new T.BufferGeometry(),
    seed = new Float32Array(DROPS * 4)
  for (let i = 0; i < DROPS; i++) {
    const jet = i % 4 === 0
    seed[i * 4] = i * 2.39996
    seed[i * 4 + 1] = jet ? 0.2 + ((i * 37) % 71) / 90 : 1.6 + ((i * 53) % 97) / 38
    seed[i * 4 + 2] = jet ? 4 + ((i * 29) % 83) / 17 : 2 + ((i * 41) % 89) / 24
    seed[i * 4 + 3] = 0.4 + ((i * 61) % 67) / 67
  }
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(DROPS * 3), 3))
  g.setAttribute('seed', new T.BufferAttribute(seed, 4))
  const uniforms = { age: { value: 0 }, tall: { value: 1 } }
  const spray = new T.Points(
    g,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec4 seed;uniform float age,tall;varying float a;
        void main(){float t=age;vec3 p=vec3(cos(seed.x)*seed.y*t,seed.z*t-4.9*t*t,sin(seed.x)*seed.y*t);
        a=step(0.,p.y+.05)*(1.-smoothstep(.25,1.5,t))*(.35+.5*seed.w);
        vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;
        gl_PointSize=clamp((.05+.16*seed.w)*(1.+t*1.6)*tall/max(-v.z,.3),1.5,90.);}`,
      fragmentShader:
        'varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(.80,.87,.90),a*(1.-smoothstep(.1,1.,r)));}',
    }),
  )
  spray.frustumCulled = false
  const ring = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { age: uniforms.age, drift: air.drift },
      transparent: true,
      depthWrite: false,
      vertexShader: 'varying vec2 q;void main(){q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 q;uniform float age;uniform sampler2D drift;
        void main(){float r=length(q),n=texture2D(drift,q*.35).a,m=texture2D(drift,q*.9+.3).b;
        float foam=smoothstep(.52,.74,n*.6+m*.55)*(1.-smoothstep(.35,.95,r));
        float crest=exp(-pow((r-.80)/.05,2.))*.5+exp(-pow((r-.58)/.04,2.))*.25;
        gl_FragColor=vec4(vec3(.74,.82,.85),(foam*.8+crest*(.4+.8*n))*(1.-smoothstep(.5,3.2,age)));}`,
    }),
  )
  ring.rotation.x = -Math.PI / 2
  ring.renderOrder = 3
  spray.renderOrder = 6
  mist.add(ring, spray)
  mist.visible = false
  scene.add(mist)
}
function animateSplash(t) {
  if (t > 3.2) {
    mist.visible = false
    return
  }
  const [ring, spray] = mist.children
  spray.material.uniforms.age.value = Math.max(0, t)
  spray.material.uniforms.tall.value = canvas.height * 0.5 * camera.projectionMatrix.elements[5]
  ring.scale.setScalar(0.8 + 3.1 * Math.sqrt(Math.max(0, t)))
}
// A short salute for flying through a hole in the rock.
let cheered = 0
function cheer() {
  cheered = run.threaded.length
  const el = $('thread')
  el.lastElementChild.textContent = cheered + ' of ' + arches
  el.firstElementChild.textContent = run.threaded.at(-1).label
  el.classList.remove('show')
  void el.offsetWidth
  el.classList.add('show')
  sound.pulse(0.3, 0.22, 740)
}
function tick(dt) {
  if (impact) {
    impact.advance(dt, (hit) => tape.capture(hit))
    if (impact.finished) tape.capture(impact, true)
    if (impact.splash) {
      mist.visible = true
      mist.userData.start = tape.splash.t - tape.contact
      mist.position.set(tape.splash.x, 0.035, tape.splash.z)
      sound.event('splash')
    } else if (impact.sound > 1.05 && impact.time > thudAt) {
      sound.event('impact', Math.min(1.4, 0.23 + impact.sound * 0.15))
      thudAt = impact.time + 0.11
    }
    if (impact.finished) result()
    return
  }
  const press = (...codes) => (codes.some((k) => keys.has(k)) ? 1 : 0)
  const turn = clamp(
    sx + padState.x + press('KeyD', 'ArrowRight') - press('KeyA', 'ArrowLeft'),
    -1,
    1,
  )
  const forward = clamp(
    sy + padState.y + press('KeyW', 'ArrowUp') - press('KeyS', 'ArrowDown'),
    -1,
    1,
  )
  const modifier = padState.bumper || !!press('ShiftLeft', 'ShiftRight')
  acc += dt
  while (acc >= 1 / 120) {
    run.step(1 / 120, { turn, forward, run: modifier, stunt: modifier || stuntTouch !== null })
    if (run.f) tape.record(run, run.mode !== 'air')
    if (run.threaded.length > cheered) cheer()
    acc -= 1 / 120
  }
  if (run.mode === 'crashed' && Impact) {
    // Keep the final animated pose, then let rigid bodies take control.
    pilot.root.position.set(run.x, run.contactY ?? run.y, run.z)
    pilot.root.rotation.set(bodyPitch(run.f), -run.yaw, -bodyRoll(run.f), 'YXZ')
    pilot.update({
      time: elapsed,
      cycle: run.cycle,
      walk: run.walk,
      exitTime: run.f.time,
      trim: run.f.trim,
      tuck: run.f.tuck,
      loop: run.f.loop,
      airspeed: run.speed,
      flight: run.f.flight,
      spread: run.f.spread,
      bank: run.f.bank / MAX_BANK,
      stuntRate: run.f.stuntRate,
      chute: run.f.chute,
    })
    startEye.subVectors(camera.position, pilot.root.position)
    if (head || startEye.length() < 3 || startEye.length() > 11)
      startEye.set(-Math.sin(run.yaw) * 4.2, 1.7, Math.cos(run.yaw) * 4.2)
    head = false
    thudAt = 0
    for (const s of sights) s.move?.(elapsed)
    impact = new Impact(pilot, run, sights.filter((s) => s.getColliders))
    tape.capture(impact, true)
    screen('play')
    if (run.reason !== 'Water landing') sound.event('impact', 0.78)
  } else if (run.mode === 'crashed' || run.mode === 'landed') {
    sound.pulse(0.78, 0.4, 440)
    result()
  }
}
// Skimming a slope is the point of the flight, so being low is no alarm by
// itself. Ask for the canopy when the best glide would meet the ground soon,
// and hold the message long enough to read.
let alarm = 0
function outOfSlope() {
  const ux = Math.sin(run.yaw),
    uz = -Math.cos(run.yaw)
  let short = run.clearance < 150 && run.y < 260
  for (let d = 70; d <= 300 && !short; d += 46)
    short = run.y - d / 2.55 < floor(run.x + ux * d, run.z + uz * d) + 3
  alarm = short ? Math.min(alarm + 1, 90) : Math.max(0, alarm - 2)
  return alarm > 24
}
function hud(clearance) {
  const f = run.f,
    air = !!f,
    open = f?.opening > 0
  const h = air ? clearance : run.y - 0.96
  const danger = air && !open && f.time > 3.2 && outOfSlope()
  setText(
    $('status'),
    air
      ? open
        ? f.stunt && f.chute === 1
          ? { roll: 'Canopy roll', frontflip: 'Front flip', backflip: 'Backflip' }[f.stunt]
          : f.trim > 0.4
            ? 'Flare'
            : 'Parachute'
        : f.time < 1
          ? 'Exit'
          : f.stunt
            ? { roll: 'Barrel roll', flip: 'Half roll', tornado: 'Tornado' }[f.stunt]
            : f.inverted
              ? 'Inverted'
              : f.tuck > 0.68
                ? 'Tucked dive'
                : f.vy > 1
                  ? 'Climbing'
                  : 'Wingsuit'
      : run.exploring
        ? 'Explore'
        : starts[run.index].name,
  )
  setText($('spd'), fmt(Math.abs(run.speed) * 3.6))
  setText($('alt'), fmt(h))
  setText($('heightUnit'), air ? 'm clearance' : 'm above sea')
  const climbing = air && f.vy > 0.1
  setText(
    $('ratio'),
    climbing
      ? '+' + f.vy.toFixed(1)
      : air && f.vy < -0.1
        ? Math.min(9.9, f.speed / -f.vy).toFixed(1)
        : '–',
  )
  setText($('ratioUnit'), climbing ? 'm/s climb' : 'Glide')
  document.querySelector('.glide').hidden = !air || f.time < 1
  const hint = $('hint')
  ride = air ? null : liftNearby()
  const message = !air
    ? ride
      ? (touch ? 'Tap ' : padState.connected ? 'A' : 'Space') + (touch ? 'Ride' : '') + ' to ' + ride.label
      : run.ready
      ? touch
        ? 'Tap Jump'
        : 'Space to jump'
      : run.exploring
        ? elapsed - controlTime < 4
          ? 'Ride the lift, or find an edge to jump from'
          : ''
        : touch
          ? 'Push the stick up to reach the edge'
          : 'Walk to the cliff edge'
    : danger
      ? touch
        ? 'Tap Deploy to open your parachute'
        : 'Space to open your parachute'
      : !open && f.time < 1.3
        ? ''
        : elapsed - controlTime < 4.5
          ? open
            ? touch
              ? 'Pull back to flare · Stunt + ↓ to flip'
              : 'S to flare · Shift + S to flip'
            : touch
              ? 'Stick up to dive · Down to pull up'
              : 'W to tuck · S to climb'
          : ''
  const stuntHeld =
    stuntTouch !== null || padState.bumper || keys.has('ShiftLeft') || keys.has('ShiftRight')
  const stuntsAvailable = stuntReady(f)
  hint.classList.toggle('clear', !stuntsAvailable)
  $('stunt').hidden = !stuntsAvailable
  const gamepad = padState.connected
  const controlsHint =
    stuntsAvailable && stuntHeld && !f.stunt
      ? open
        ? '← → Roll · ↓ Backflip · ↑ Front flip'
        : '← → Roll · ↓ Invert · ↑ Tornado'
      : stuntsAvailable && f.inverted
        ? touch
          ? 'Inverted · Stunt + ↓ to recover'
          : 'Controls reversed · ' + (gamepad ? 'Bumper + ↓' : 'Shift + S') + ' to recover'
        : message
  const padHint = gamepad
    ? !air && run.ready
      ? 'A to jump'
      : danger
        ? 'A to open your parachute'
        : air && elapsed - controlTime < 4.5 && !stuntHeld && !f.inverted
          ? open
            ? 'Pull back to flare · Bumper + ↓ to flip'
            : f.time > 1.3
              ? 'Center the left stick to glide'
              : ''
          : null
    : null
  const displayedHint = danger ? padHint || message : padHint || controlsHint
  setText(
    hint,
    open && !stuntsAvailable ? 'Canopy opening' : !danger && f?.stunt ? '' : displayedHint,
  )
  hint.classList.toggle('urgent', !!danger)
  $('jump').hidden = open || (run.exploring && !run.ready && !ride)
  $('jump').classList.toggle('wait', !air && !run.ready && !ride)
  const state = ride
    ? 'lift'
    : open
    ? 'canopy'
    : air
      ? 'flying'
      : run.exploring && !run.ready
        ? 'exploring'
        : 'walking'
  const helpKey = state + gamepad + stuntsAvailable
  if (currentHelp !== helpKey) {
    currentHelp = helpKey
    const items = air
      ? [
          ['A D', 'Steer'],
          ['W', open ? 'Dive' : 'Tuck'],
          ['S', open ? 'Flare' : 'Pull up'],
        ]
      : [
          ['W S', 'Walk'],
          ['A D', 'Turn'],
          ['Shift', 'Run'],
        ]
    if (stuntsAvailable) items.push(['Shift', 'Stunt'])
    if (state === 'exploring') items.push(['R', 'Return'])
    else if (!open) items.push(['Space', ride ? 'Ride' : air ? 'Deploy' : 'Jump'])
    if (gamepad) {
      items.length = 0
      items.push(['L', air ? 'Fly' : 'Move'], ['R', 'Look'], ['Y', 'View'])
      if (!air || stuntsAvailable) items.push(['LB', air ? 'Stunt' : 'Run'])
      if (!open) items.push(['A', ride ? 'Ride' : air ? 'Deploy' : 'Jump'])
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
    $('jump')
      .querySelector('use')
      .setAttribute('href', air ? '#chute' : '#wings')
    $('jump').querySelector('strong').textContent = ride ? 'Ride' : air ? 'Deploy' : 'Jump'
  }
  // In the air the marker shows the landing field, on foot the nearest lift.
  const label = $('course'),
    goal = air || !run.exploring ? field : resort.nearest(run.x, run.z),
    dist = Math.hypot(run.x - goal.x, run.z - goal.z)
  landing.set(goal.x, goal.level + 15, goal.z).project(camera)
  label.hidden =
    !(air || run.exploring) ||
    dist < (air ? 71 : 22) ||
    landing.z >= 1 ||
    landing.z <= -1 ||
    Math.abs(landing.x) > 0.92 ||
    Math.abs(landing.y) > 0.82 ||
    (air && f.time < 1.8) ||
    (Math.abs(landing.x) < 0.14 && landing.y < 0.01 && landing.y > -0.41)
  if (!label.hidden) {
    label.style.left = 50 + landing.x * 50 + '%'
    label.style.top = 50 - landing.y * 50 + '%'
    setText(label.lastElementChild, (air ? '' : 'Lift ') + fmt(dist) + ' m')
  }
}
// Camera easing that carries over from one frame to the next.
function follow(dt) {
  look.update(dt)
  zoom = mix(zoom, smooth(16, 104, run.speed), 1 - Math.exp(-3.1 * dt))
}
function render(dt, clearance = aboveLedges(run.x, run.y, run.z)) {
  if (impact) {
    observeImpact(dt)
    return
  }
  const home = mode === 'home' || (['select', 'graphics'].includes(mode) && overlayOrigin === 'home')
  const f = run.f,
    fly = f?.flight || 0,
    chute = f?.chute || 0,
    bank = f?.bank || 0,
    pitch = f?.pitch || 0
  const narrow = clamp(1.26 - camera.aspect, 0, 1)
  pos.set(run.x, run.y, run.z)
  pilot.root.visible = !head || home
  pilot.root.position.copy(pos)
  pilot.root.rotation.set(f ? bodyPitch(f) : 0, -run.yaw, f ? -bodyRoll(f) : 0, 'YXZ')
  pilot.update({
    time: elapsed,
    dt,
    walk: run.walk,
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
    chute,
    crashed: run.mode === 'crashed',
  })
  follow(dt)
  const introSwing = home ? Math.sin(elapsed * 0.133) * 0.027 : 0
  const yaw = run.yaw + look.yaw + introSwing - (home ? 0.18 * narrow : 0)
  const dy = home
    ? -0.378 - 0.078 * narrow + Math.sin(elapsed * 0.17) * 0.012
    : (head ? -0.16 : -0.39) +
      pitch * (head ? 0.91 : 0.71 + 0.18 * smooth(0.2, 1.15, -pitch)) -
      0.105 * fly +
      look.pitch
  camera.fov = home ? 66 + 9 * narrow : (head ? 79 : 63) + zoom * 19 + 14 * narrow
  camera.updateProjectionMatrix()
  if (head && !home) {
    camera.position.copy(pos)
    camera.position.y += 0.71 * (1 - fly) + 0.18 * fly
    camera.rotation.set(dy + (f?.loop || 0), -yaw, -bank * 0.65 - (f?.roll || 0), 'YXZ')
  } else {
    const dist = home
      ? 3.72 + 1.05 * narrow
      : 4.2 - 1.08 * fly + chute * 5.55 + narrow * (0.84 + 1.25 * fly + 2 * chute)
    if (!home) {
      target.copy(pos)
      if (chute) canopyFocus(target, f)
      chase(camera, target, yaw, dy, dist, floor, rockContact)
    } else {
      const l = dist * Math.cos(dy)
      camera.position.set(
        pos.x - Math.sin(yaw) * l,
        pos.y - dist * Math.sin(dy),
        pos.z + Math.cos(yaw) * l,
      )
      // Avoid putting the chase view inside a cliff on steep exits.
      for (let k = 1; k <= 6; k++) {
        const u = k / 6
        const ground = run.floor(mix(pos.x, camera.position.x, u), mix(pos.z, camera.position.z, u))
        camera.position.y = Math.max(camera.position.y, pos.y + (ground + 0.3 - pos.y) / u)
      }
      target.copy(pos)
      if (home) target.x -= dist * 0.225 * camera.aspect * (1 - smooth(0.22, 0.6, narrow))
      camera.lookAt(target)
    }
    camera.rotateX(home ? 0.128 + 0.014 * narrow : 0.126 * (1 - chute) + 0.024 * fly)
    camera.rotateZ(-bank * 0.24 - 0.093 * Math.sin(f?.roll || 0))
  }
  if (f && !home) {
    // Small angular buffet, never displace the collision body.
    const force = zoom * (0.0011 + 0.0024 * zoom + 0.0018 * (1 - smooth(4, 80, clearance))) * fly
    camera.rotateX(force * (Math.sin(elapsed * 32) + 0.57 * Math.sin(elapsed * 65)))
    camera.rotateY(force * (Math.sin(elapsed * 25) + 0.4 * Math.sin(elapsed * 41)))
  }
  camera.updateMatrixWorld()
  if (mode === 'play') hud(clearance)
  drawWorld(pos, elapsed)
}
let adapted = 0,
  adaptedAt = -9
function drawWorld(point, time, speed = impact ? 0 : run.speed) {
  air.airTime.value = time
  // Kilometres of haze and a glove in front of the lens share one depth
  // buffer, so the near plane moves out whenever nothing is close to it.
  const eye = camera.position,
    near = clamp(Math.min(eye.distanceTo(point) * 0.22, (eye.y - floor(eye.x, eye.z)) * 0.4), 0.1, 1.4)
  if (Math.abs(near - camera.near) > 0.02) {
    camera.near = near
    camera.updateProjectionMatrix()
  }
  const light = probe((point.x - X0) / SPAN, (point.z - Z0) / SPAN)
  const lift = smooth(40, 400, point.y - floor(point.x, point.z))
  sunlight.intensity = 3.3 * mix(light, 1, lift)
  // Eyes open up under the trees and in the gorge, and close again slowly.
  const want = 0.66 * mix(1.55, 1, Math.max(light, smooth(18, 90, point.y - floor(point.x, point.z))))
  adapted = Math.abs(time - adaptedAt) > 0.5 || !adapted ? want : mix(adapted, want, 1 - Math.exp(-Math.abs(time - adaptedAt) * 1.8))
  adaptedAt = time
  renderer.toneMappingExposure = adapted
  ground.update(camera)
  dome(camera)
  for (const s of sights) s.update?.(camera, time, point)
  debris(tape, mode === 'replay' ? time - tape.start : tape.duration)
  pilot.lod(camera.position.distanceTo(pilot.root.position))
  shadow.draw()
  shadows.draw(point)
  lens.render(smooth(26, 104, speed))
}
function showReplay(dt) {
  const frame = player.update(dt, camera, pilot, floor, rockContact, aboveLedges)
  if (!frame) return
  mist.visible = !!tape.splash && frame.t >= tape.splash.t
  if (mist.visible) {
    mist.position.set(tape.splash.x, 0.035, tape.splash.z)
    animateSplash(frame.t - tape.splash.t)
  }
  drawWorld(pilot.root.position, frame.clock, frame.speed)
}
function simulate(dt) {
  // Keep world motion (cabins, riders, water) on the same clock as the pilot.
  if (impact) {
    const before = impact.time
    tick(dt)
    elapsed += impact.time - before
  } else {
    elapsed += dt
    if (mode === 'play') tick(dt)
  }
}
function loop(now) {
  requestAnimationFrame(loop)
  if (document.hidden || lost || held) return
  const raw = (now - last) * 0.001,
    dt = clamp(raw, 0, 0.15)
  last = now
  pollPad(dt)
  if (mode === 'replay') {
    showReplay(dt)
    return
  }
  let clearance
  if (mode === 'play' || mode === 'home') {
    simulate(dt)
    clearance = aboveLedges(run.x, run.y, run.z)
    sound.update(impact?.speed ?? run.speed, run.f ? 0 : run.walk, mode === 'play', dt, {
      roll: run.f?.roll || 0,
      loop: run.f?.loop || 0,
      tuck: run.f?.tuck || 0,
      stuntRate: impact ? 0 : run.f?.stuntRate || 0,
      bank: run.f?.bank || 0,
      chute: impact ? 0 : run.f?.chute || 0,
      spread: impact ? 0 : run.f?.spread || 0,
      near: clearance,
      underwater: !!impact && impact.center.y < 0,
    })
    if (raw < 10) {
      fps += raw
      frames++
    }
    if (fps > 1.2) {
      counter.textContent =
        profiles[tier][0] +
        '  ·  ' +
        Math.round(frames / fps) +
        ' FPS  ·  ' +
        canvas.width +
        ' × ' +
        canvas.height
      const newQ = clamp(
        quality *
          (frames / fps < 10
            ? 0.65
            : frames / fps < 32
              ? 0.86
              : frames / fps < 51
                ? 0.948
                : frames / fps > 58
                  ? 1.032
                  : 1),
        0.72,
        1,
      )
      if (newQ !== quality) {
        quality = newQ
        resize()
      }
      fps = frames = 0
    }
  } else if (frozen) return
  else frozen = true
  render(dt, clearance)
}
// Lets tools/play.mjs fly the real game without drawing every frame. Only
// `vite build --mode harness` includes this. The public build drops it, and
// tools/check-cloudflare.mjs stops a release that still contains it.
function testControls() {
  const state = () => ({
    screen: mode,
    site: starts[run.index].name,
    phase: run.mode,
    ready: run.ready,
    x: run.x,
    y: run.y,
    z: run.z,
    kmh: run.speed * 3.6,
    clearance: aboveLedges(run.x, run.y, run.z),
    reason: run.reason,
    clock: elapsed,
    airtime: run.f?.time ?? 0,
    climb: run.f?.vy ?? 0,
    tuck: run.f?.tuck ?? 0,
    stunt: run.f?.stunt || '',
    inverted: !!run.f?.inverted,
    canopy: run.f?.chute ?? 0,
    yaw: run.yaw,
    bank: run.f?.bank ?? 0,
    ahead: run.f?.speed ?? 0,
    arches: run.threaded.length,
    impact: impact ? impact.time : null,
    recorded: tape.duration,
  })
  return {
    state,
    // A free camera for checking places the pilot is not.
    view(eye, look, fov = 62, time = elapsed) {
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
    height: (x, z) => world.height(x, z),
    // What one frame costs: draw calls and triangles over every pass.
    cost() {
      renderer.info.autoReset = false
      renderer.info.reset()
      drawWorld(pos, elapsed)
      const { calls, triangles } = renderer.info.render
      renderer.info.autoReset = true
      return { calls, triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }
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
    step() {
      render(0)
    },
    draw() {
      shadows.invalidate()
      if (mode === 'replay') {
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
  const maker = new T.PMREMGenerator(renderer)
  const { texture } = maker.fromScene(room, 0, 0.1, 100)
  maker.dispose()
  return texture
}
async function start() {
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
    pause()
    $('loading').hidden = false
    $('progress').textContent = 'Restoring graphics'
    $('recover').hidden = false
  })
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false
    frozen = false
    quality = 0.72
    resize()
    shadows?.invalidate()
    player.redraw()
    last = performance.now()
    $('recover').hidden = true
    $('loading').hidden = mode !== 'loading'
  })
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
  resize()
  addEventListener('resize', () => {
    resize()
    player.redraw()
    frozen = false
  })
  lens = optics(renderer, scene, camera, tier)
  skylight = new T.HemisphereLight(0xcfe2ff, 0x8f8668, tier ? 1.1 : 2.1)
  sunlight = new T.DirectionalLight(0xffe9cc, 3.3)
  sunlight.position.copy(sun)
  scene.add(skylight, sunlight)
  const loading = createPilot(tier)
  createSplash()
  // Preload physics in parallel so the large WASM module never stalls an exit.
  const ready = import('./impact.js')
    .then(async (m) => {
      await m.preparePhysics()
      Impact = m.Impact
    })
    .catch((e) => console.warn('Impact effects unavailable', e))
  const [survey, maps] = await Promise.all([openWorld(read, tier), loadMaps(tier)])
  world = survey
  maps.survey = surveyMaps(world)
  air.lightMap.value = maps.light
  air.farLight.value = maps.farLight
  air.horizon.value = maps.horizon
  air.drift.value = driftMap()
  probe = lightProbe(maps.light)
  $('progress').textContent = 'Raising the mountain'
  await next()
  pilot = await loading
  debris = createDebris(scene, world)
  shadow = pilotShadow(renderer, pilot, world)
  shadows = cascades(renderer, scene, tier, shadow.uniforms)
  dome = addSky(scene, maps.sky)
  if (tier) scene.environment = skyReflections(renderer, maps.sky)
  scene.environmentIntensity = 0.62
  ground = addGround(scene, renderer, world, maps, shadows)
  addWater(scene, world, maps, maps.sky)
  await next()
  $('progress').textContent = 'Planting the forest'
  sights.push(await addCrags(scene, world, maps, shadows, read))
  sights.push((resort = await addResort(scene, world, maps, shadows, read)))
  addStream(scene, world, resort.places.stream)
  sights.push(addTurf(scene, world, maps, shadows))
  sights.push(await addForest(scene, world, maps, shadows, read))
  await next()
  $('progress').textContent = 'Preparing the exit'
  await ready
  await next()
  scene.add(pilot.root)
  dress(pilot.root, tier)
  const rocks = sights[0]
  arches = rocks.arches.length
  run = new Run(world, blocked, rocks.thread)
  controls()
  place(
    starts[Number(presetURL.searchParams.get('site'))]
      ? Number(presetURL.searchParams.get('site'))
      : 0,
    true,
  )
  render(0)
  last = performance.now()
  requestAnimationFrame(loop)
  if (import.meta.env.MODE === 'harness') window.fallLineTest = testControls()
}
$('recover').onclick = () => {
  presetURL.searchParams.set('detail', 0)
  location.replace(presetURL.href)
}
start().catch((err) => {
  console.error(err)
  $('home').hidden = true
  document.querySelector('.tools').hidden = true
  $('loading').hidden = false
  $('progress').textContent = err.message.includes('WebGL')
    ? 'WebGL 2 is required. Enable hardware acceleration or open in Safari or Chrome.'
    : 'Unable to load the game. ' + err.message
  $('loading').querySelector('i')?.remove()
  $('recover').hidden = false
})
