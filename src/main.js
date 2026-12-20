import './style.css'
import { createDebris } from './debris.js'
import { FlightTape } from './replay.js'
import { playback } from './player.js'
import { pilotShadow } from './shadow.js'
import { addBridge } from './bridge.js'
import * as T from 'three'
import { terrain, starts, clamp, mix, smooth } from './world.js'
import { addLandscape } from './landscape.js'
import { createPilot } from './pilot.js'
import { addFlora } from './flora.js'
import { addLandmarks } from './landmarks.js'
import { Run } from './run.js'
import { Sound } from './audio.js'

const $ = (id) => document.getElementById(id)
const stage = $('stage'),
  canvas = $('view')
const touch = navigator.maxTouchPoints > 0 || matchMedia('(pointer:coarse)').matches
const low = touch || (navigator.hardwareConcurrency || 6) < 5
const sound = new Sound()
const tape = new FlightTape()
let replayFrom, shadow, debris
const player = playback(tape, sound, closeReplay)
const floor = (x, z) => run.floor(x, z)
const fmt = (n) => Math.round(n).toLocaleString('en-US')
const next = () => new Promise((done) => requestAnimationFrame(done))
const keys = new Set()
let run, renderer, camera, scene, pilot, flora, town, bridge, landscape, world
let impact = null,
  Impact = null,
  thudAt = 0
const impactEye = new T.Vector3()
const startEye = new T.Vector3()
const mist = new T.Group()
let mode = 'loading',
  elapsed = 0,
  head = false,
  mouse = null,
  stick = null,
  sx = 0,
  sy = 0,
  orbit = 0,
  tilt = 0
let last = 0,
  acc = 0,
  zoom = 0,
  controlTime = 0,
  currentHelp = '',
  overlayOrigin = '',
  frozen = false,
  fps = 0,
  frames = 0
let quality = 1,
  cap = low ? 1.46 : 1.85
const pos = new T.Vector3(),
  target = new T.Vector3(),
  landing = new T.Vector3()
const setText = (el, text) => {
  if (el.textContent !== text) el.textContent = text
}
function resize() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  camera.aspect = w / h
  const d = Math.min(cap, devicePixelRatio, Math.sqrt((low ? 1160000 : 2450000) / (w * h)))
  renderer.setPixelRatio(Math.max(0.5, quality * d))
  renderer.setSize(w, h, false)
  camera.updateProjectionMatrix()
}
function clear() {
  keys.clear()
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
  $('overlay').hidden = !['pause', 'select', 'result'].includes(name)
  document.querySelector('.tools').hidden = name !== 'home' && name !== 'play'
  $('menu').hidden = name !== 'play'
  $('cam').hidden = name !== 'play' || !!impact
  $('loading').hidden = true
  frozen = false
}
function place(i = run.index, home = false) {
  tape.reset()
  acc = 0
  impact?.dispose()
  impact = null
  mist.visible = false
  run.reset(i, home)
  screen(home ? 'home' : 'play')
  if (!home) sound.start()
  head = false
  orbit = tilt = zoom = 0
  controlTime = elapsed
  $('current').textContent = $('viewpoint').textContent = starts[i].name
  $('elevation').textContent = fmt(starts[i].altitude) + ' m'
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
function select() {
  overlayOrigin = mode
  dialog(
    'select',
    'Western Norway',
    'Launch sites',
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
          fmt(s.altitude) +
          ' m</span></button>',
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
  dialog(
    'pause',
    starts[run.index].name,
    'Paused',
    rows(
      touch
        ? [
            ['Walk or fly', 'Left stick'],
            ['Look around', 'Drag the view'],
            ['Dive / pull up', 'Stick up / down'],
            ['Jump / canopy', 'Orange button'],
          ]
        : [
            ['Move / turn', 'W S / A D'],
            ['Sprint / look', 'Shift / drag'],
            ['Dive / pull up', 'W / S'],
            ['Jump / canopy', 'Space'],
            ['Camera / restart', 'C / R'],
          ],
    ),
    [['Resume', resume], ...replayButton(), ['Restart', () => place()], ['Launch sites', select]],
  )
}
function resume() {
  sound.start()
  screen('play')
  last = performance.now()
}
function back() {
  if (mode === 'select') {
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
  if (safe) data.push(['Best landed distance', fmt(best) + ' m'])
  const actions = [['Fly again', () => place()], ...replayButton(), ['Launch sites', select]]
  if (safe)
    actions.push([
      'Explore on foot',
      () => {
        tape.reset()
        run.explore()
        currentHelp = ''
        orbit = tilt = 0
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
  if (run.action()) {
    controlTime = elapsed
    // Ignore the walk input that triggered an exit. Keep steering on deployment.
    if (!run.f.opening) {
      tape.reset(elapsed)
      tape.record(run, true)
      // The takeoff stick re-centres while the thumb is still touching the screen.
      keys.clear()
      sx = sy = 0
      $('stick').firstElementChild.style.transform = ''
    }
    orbit = tilt = 0
    sound.event(run.f.opening ? 'deploy' : 'jump')
  }
}
function switchCam() {
  if (impact) return
  head = !head
  orbit = tilt = 0
}
function controls() {
  stage.classList.toggle('touchDevice', touch)
  $('enter').onclick = $('skip').onclick = () => place()
  $('choose').onclick = select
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
  canvas.onpointerdown = (e) => {
    if (mode !== 'play' && mode !== 'replay') return
    mouse = { id: e.pointerId, x: e.clientX, y: e.clientY }
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    if (mouse?.id !== e.pointerId) return
    const dx = (e.clientX - mouse.x) * 0.005,
      dy = (e.clientY - mouse.y) * 0.004
    if (mode === 'replay') player.rotate(dx, dy)
    else {
      if (run.mode === 'walk') run.yaw += dx
      else orbit += dx
      tilt = clamp(tilt - dy, -0.82, 0.68)
    }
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
function createSplash() {
  const g = new T.BufferGeometry()
  const points = new Float32Array(3 * 135)
  const speed = new Float32Array(points.length)
  for (let i = 0; i < speed.length; i += 3) {
    const a = i * 2.39996,
      r = 1.1 + (i % 8) * 0.38
    speed[i] = Math.cos(a) * r
    speed[i + 1] = 1.3 + (5 * ((i * 13) % 73)) / 73
    speed[i + 2] = Math.sin(a) * r
  }
  g.setAttribute('position', new T.BufferAttribute(points, 3))
  const spray = new T.Points(
    g,
    new T.PointsMaterial({
      color: 0xe0f6ff,
      transparent: true,
      size: 0.061,
      opacity: 0.72,
      depthWrite: false,
    }),
  )
  spray.userData.speed = speed
  spray.frustumCulled = false
  const ring = new T.Mesh(
    new T.RingGeometry(0.94, 1, 64),
    new T.MeshBasicMaterial({ color: 0xd8f3fd, transparent: true, opacity: 0.6, depthWrite: false }),
  )
  ring.rotation.x = -Math.PI / 2
  mist.add(spray, ring)
  mist.visible = false
  scene.add(mist)
}
function animateSplash(t) {
  if (t > 1.9) {
    mist.visible = false
    return
  }
  const [spray, ring] = mist.children,
    attr = spray.geometry.attributes.position,
    speed = spray.userData.speed
  for (let i = 0; i < speed.length; i += 3) {
    attr.setXYZ(i / 3, t * speed[i], t * (speed[i + 1] - 4.9 * t), t * speed[i + 2])
  }
  attr.needsUpdate = true
  spray.material.opacity = 0.75 * (1 - smooth(0.18, 1.25, t))
  ring.material.opacity = 0.45 * (1 - smooth(0.08, 1.9, t))
  ring.scale.setScalar(0.54 + 2.77 * t)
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
  const turn = clamp(sx + press('KeyD', 'ArrowRight') - press('KeyA', 'ArrowLeft'), -1, 1)
  const forward = clamp(sy + press('KeyW', 'ArrowUp') - press('KeyS', 'ArrowDown'), -1, 1)
  acc += dt
  while (acc >= 1 / 120) {
    run.step(1 / 120, { turn, forward, run: press('ShiftLeft', 'ShiftRight') })
    if (run.f) tape.record(run, run.mode !== 'air')
    acc -= 1 / 120
  }
  if (run.mode === 'crashed' && Impact) {
    // Keep the final animated pose, then let rigid bodies take control.
    pilot.root.position.set(run.x, run.contactY ?? run.y, run.z)
    pilot.root.rotation.set(run.f.pitch, -run.yaw, -run.f.bank * (1 - 0.76 * run.f.chute), 'YXZ')
    pilot.update({
      time: elapsed,
      airspeed: run.speed,
      flight: run.f.flight,
      spread: run.f.spread,
      bank: run.f.bank / 1.1,
      chute: run.f.chute,
    })
    startEye.subVectors(camera.position, pilot.root.position)
    if (head || startEye.length() < 3 || startEye.length() > 11)
      startEye.set(-Math.sin(run.yaw) * 4.2, 1.7, Math.cos(run.yaw) * 4.2)
    head = false
    thudAt = 0
    bridge.update(elapsed)
    impact = new Impact(pilot, run, [town, flora, bridge])
    tape.capture(impact, true)
    screen('play')
    if (run.reason !== 'Water landing') sound.event('impact', 0.78)
  } else if (run.mode === 'crashed' || run.mode === 'landed') {
    sound.pulse(0.78, 0.4, 440)
    result()
  }
}
function hud() {
  const f = run.f,
    air = !!f,
    open = f?.opening > 0
  const h = air ? run.clearance : run.y - 0.96
  const danger = air && !open && h < 146 && f.time > 3.2
  setText(
    $('status'),
    air
      ? open
        ? 'Parachute'
        : f.time < 1
          ? 'Exit'
          : 'Wingsuit'
      : run.exploring
        ? 'Explore'
        : starts[run.index].name,
  )
  setText($('spd'), fmt(Math.abs(run.speed) * 3.6))
  setText($('alt'), fmt(h))
  setText($('heightUnit'), air ? 'm clearance' : 'm above sea')
  setText($('ratio'), air ? (f.vy < -0.1 ? Math.min(9.9, f.speed / -f.vy).toFixed(1) : '–') : '')
  document.querySelector('.glide').hidden = !air
  const hint = $('hint')
  const message = !air
    ? run.ready
      ? touch
        ? 'Tap Jump'
        : 'Space to jump'
      : run.exploring
        ? elapsed - controlTime < 4
          ? touch
            ? 'Pause to choose a new launch site'
            : 'Press R to return to the cliff'
          : ''
        : touch
          ? 'Push the stick up to reach the edge'
          : 'Walk to the cliff edge'
    : danger
      ? touch
        ? 'Tap Deploy to open your parachute'
        : 'Space to open your parachute'
      : elapsed - controlTime < 4.5
        ? open
          ? touch
            ? 'Pull back to flare'
            : 'Hold S to flare'
          : touch
            ? 'Stick up to dive · Down to pull up'
            : 'Glide with the keys released'
        : ''
  setText(hint, message)
  hint.classList.toggle('urgent', !!danger)
  $('jump').hidden = open || (run.exploring && !run.ready)
  $('jump').classList.toggle('wait', !air && !run.ready)
  const state = open
    ? 'canopy'
    : air
      ? 'flying'
      : run.exploring && !run.ready
        ? 'exploring'
        : 'walking'
  if (currentHelp !== state) {
    currentHelp = state
    const items = air
      ? [
          ['A D', 'Steer'],
          ['W', open ? 'Speed up' : 'Dive'],
          ['S', open ? 'Flare' : 'Pull up'],
        ]
      : [
          ['W S', 'Walk'],
          ['A D', 'Turn'],
          ['Shift', 'Run'],
        ]
    if (state === 'exploring') items.push(['R', 'Return'])
    else if (!open) items.push(['Space', air ? 'Deploy' : 'Jump'])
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
    $('jump').querySelector('strong').textContent = air ? 'Deploy' : 'Jump'
  }
  const label = $('course'),
    site = starts[run.index],
    dist = Math.hypot(run.x - site.x, run.z - site.lz)
  landing.set(site.x, site.level + 15, site.lz).project(camera)
  label.hidden =
    !air ||
    dist < 71 ||
    landing.z >= 1 ||
    landing.z <= -1 ||
    Math.abs(landing.x) > 0.92 ||
    Math.abs(landing.y) > 0.82 ||
    f.time < 1.8 ||
    (Math.abs(landing.x) < 0.14 && landing.y < 0.01 && landing.y > -0.41)
  if (!label.hidden) {
    label.style.left = 50 + landing.x * 50 + '%'
    label.style.top = 50 - landing.y * 50 + '%'
    setText(label.lastElementChild, fmt(dist) + ' m')
  }
}
function render(dt) {
  if (impact) {
    observeImpact(dt)
    return
  }
  const home = mode === 'home' || (mode === 'select' && overlayOrigin === 'home')
  const f = run.f,
    fly = f?.flight || 0,
    chute = f?.chute || 0,
    bank = f?.bank || 0,
    pitch = f?.pitch || 0
  const narrow = clamp(1.26 - camera.aspect, 0, 1)
  pos.set(run.x, run.y, run.z)
  pilot.root.visible = !head || home
  pilot.root.position.copy(pos)
  pilot.root.rotation.set(pitch, -run.yaw, -bank * (1 - 0.76 * chute), 'YXZ')
  pilot.update({
    time: elapsed,
    dt,
    walk: run.walk,
    airspeed: run.speed,
    flight: fly,
    spread: f?.spread || 0,
    bank: bank / 1.1,
    chute,
    crashed: run.mode === 'crashed',
  })
  if (!mouse && f) {
    tilt *= Math.exp(-3 * dt)
    orbit *= Math.exp(-4 * dt)
  }
  const introSwing = home ? Math.sin(elapsed * 0.133) * 0.027 : 0
  const yaw = run.yaw + orbit + introSwing - (home ? 0.18 * narrow : 0)
  const dy = home
    ? -0.378 - 0.078 * narrow + Math.sin(elapsed * 0.17) * 0.012
    : clamp((head ? -0.16 : -0.39) + pitch * 0.71 - 0.105 * fly + tilt, -1.42, 0.83)
  zoom = mix(zoom, clamp((run.speed - 15) / 40), 1 - Math.exp(-3.1 * dt))
  camera.fov = home ? 66 + 9 * narrow : (head ? 79 : 63) + zoom * 12 + 14 * narrow
  camera.updateProjectionMatrix()
  if (head && !home) {
    camera.position.copy(pos)
    camera.position.y += 0.71 * (1 - fly) + 0.18 * fly
    camera.rotation.set(dy, -yaw, -bank * 0.65, 'YXZ')
  } else {
    const dist = home
      ? 3.72 + 1.05 * narrow
      : 4.2 - 0.24 * fly + chute * 5.55 + narrow * (0.84 + 1.25 * fly + 2 * chute)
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
    camera.rotateX(home ? 0.128 + 0.014 * narrow : 0.126 + 0.1 * chute + 0.062 * fly)
    camera.rotateZ(-bank * 0.24)
  }
  camera.updateMatrixWorld()
  if (mode === 'play') hud()
  drawWorld(pos, elapsed)
}
function drawWorld(point, time) {
  landscape(camera, time, point)
  town.update(time, camera)
  bridge.update(time)
  flora.update(camera, time)
  debris(tape, mode === 'replay' ? time - tape.start : tape.duration)
  shadow.draw()
  renderer.render(scene, camera)
}
function loop(now) {
  requestAnimationFrame(loop)
  if (document.hidden) return
  const raw = (now - last) * 0.001,
    dt = clamp(raw, 0, 0.15)
  last = now
  if (mode === 'replay') {
    const frame = player.update(dt, camera, pilot, floor)
    if (frame) {
      mist.visible = !!tape.splash && frame.t >= tape.splash.t
      if (mist.visible) {
        mist.position.set(tape.splash.x, 0.035, tape.splash.z)
        animateSplash(frame.t - tape.splash.t)
      }
      drawWorld(pilot.root.position, frame.clock)
    }
    return
  }
  if (mode === 'play' || mode === 'home') {
    // Keep world motion (especially the train) on the same clock as the pilot.
    if (impact) {
      const before = impact.time
      tick(dt)
      elapsed += impact.time - before
    } else {
      elapsed += dt
      if (mode === 'play') tick(dt)
    }
    sound.update(impact?.speed ?? run.speed, run.walk, mode === 'play', dt, {
      bank: run.f?.bank || 0,
      chute: impact ? 0 : run.f?.chute || 0,
      spread: impact ? 0 : run.f?.spread || 0,
      near: run.clearance,
      underwater: !!impact && impact.center.y < 0,
    })
    if (raw < 10) {
      fps += raw
      frames++
    }
    if (fps > 1.2) {
      const newQ = clamp(
        quality *
          (frames / fps < 10 ? 0.65 : frames / fps < 32 ? 0.86 : frames / fps > 55 ? 1.06 : 1),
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
  render(dt)
}
async function start() {
  renderer = new T.WebGLRenderer({
    canvas,
    antialias: !low,
    powerPreference: 'high-performance',
    alpha: false,
  })
  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    const reason = gl.getShaderInfoLog(vs) + ' ' + gl.getShaderInfoLog(fs)
    console.error(reason)
    throw Error('Shader error ' + reason)
  }
  scene = new T.Scene()
  scene.background = new T.Color(0xbed4e4)
  scene.fog = new T.FogExp2(0x879fac, 0.000325)
  camera = new T.PerspectiveCamera(65, 1, 0.125, 18500)
  resize()
  addEventListener('resize', () => {
    resize()
    player.redraw()
    frozen = false
  })
  const sky = new T.HemisphereLight(0xe7f5ff, 0xc8bba6, 2.32)
  const sun = new T.DirectionalLight(0xffdfae, 3.15)
  sun.position.set(-0.78, 0.49, -0.38)
  scene.add(sky, sun)
  const loading = createPilot()
  createSplash()
  // Preload physics in parallel so the large WASM module never stalls an exit.
  const ready = import('./impact.js')
    .then(async (m) => {
      await m.preparePhysics()
      Impact = m.Impact
    })
    .catch((e) => console.warn('Impact effects unavailable', e))
  await next()
  world = terrain(low)
  $('progress').textContent = 'Carving the valley'
  await next()
  pilot = await loading
  debris = createDebris(scene, world)
  shadow = pilotShadow(renderer, pilot, world)
  landscape = addLandscape(scene, world, shadow)
  await next()
  $('progress').textContent = 'Preparing the exit'
  town = addLandmarks(scene, world)
  bridge = addBridge(scene, world)
  flora = addFlora(scene, world)
  await ready
  scene.add(pilot.root)
  run = new Run(
    world,
    (x, y, z) => town.collide(x, y, z) || bridge.collide(x, y, z) || flora.collide(x, y, z),
  )
  controls()
  place(0, true)
  render(0)
  last = performance.now()
  requestAnimationFrame(loop)
}
start().catch((err) => {
  console.error(err)
  $('home').hidden = true
  document.querySelector('.tools').hidden = true
  $('loading').hidden = false
  $('progress').textContent = err.message.includes('WebGL')
    ? 'WebGL 2 is required. Enable hardware acceleration or open in Safari or Chrome.'
    : 'Unable to load the game. ' + err.message
  $('loading').querySelector('i').remove()
})
