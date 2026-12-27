import { clamp } from './world.js'
import { frameReplay, views } from './replay.js'

const $ = (id) => document.getElementById(id)
const rates = [1, 0.5, 0.25, 2]
function stamp(t) {
  return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
}

export function playback(tape, sound, onClose, surroundings) {
  const seek = $('seek')
  let start = 0,
    time = 0,
    rate = 1,
    view = 0,
    rot = 0,
    elev = 0,
    playing = false,
    dirty = false,
    dragging = false
  function play(active) {
    playing = active
    dirty = true
    $('playback')
      .querySelector('use')
      .setAttribute('href', active ? '#pause' : time >= tape.duration ? '#reset' : '#play')
    $('playback').setAttribute('aria-label', active ? 'Pause replay' : 'Play replay')
    if (!active) sound.update(0, 0, false, 0)
  }
  function toggle() {
    sound.start()
    if (time >= tape.duration) time = start
    play(!playing)
  }
  function look(a) {
    view = a
    rot = elev = 0
    dirty = true
    $('angle').lastElementChild.textContent = views[a]
    $('angle').title = views[a] + ' camera · Drag to orbit'
    $('angle').setAttribute('aria-label', views[a] + ' view. Change camera')
  }
  function speed(value) {
    rate = value
    $('rate').textContent = rate + '×'
  }
  function section(hit) {
    start = hit ? Math.max(0, tape.contact - 1.35) : 0
    time = start
    seek.min = start
    $('highlight').textContent = hit ? 'Full flight' : 'Impact'
    $('highlight').onclick = () => section(!hit)
    if (tape.contact !== null) {
      const fraction = (tape.contact - start) / (tape.duration - start)
      $('eventMark').style.left = 'calc(' + 100 * fraction + '% + ' + (7.5 - 15 * fraction) + 'px)'
    }
    speed(hit ? 0.5 : 1)
    play(true)
  }
  function open() {
    sound.start()
    dragging = false
    const hit = tape.contact !== null
    $('highlight').hidden = $('eventMark').hidden = !hit
    seek.max = tape.duration
    look(0)
    section(hit)
  }
  function scrub(t) {
    time = clamp(t, start, tape.duration)
    play(false)
  }
  $('finishReplay').onclick = onClose
  $('playback').onclick = toggle
  $('angle').onclick = () => look((view + 1) % views.length)
  $('rate').onclick = () => speed(rates[(rates.indexOf(rate) + 1) % rates.length])
  seek.oninput = () => scrub(Number(seek.value))
  seek.onpointerdown = () => {
    dragging = playing
    play(false)
  }
  seek.onchange = () => {
    if (dragging) play(time < tape.duration)
    dragging = false
  }
  seek.onpointercancel = () => {
    dragging = false
  }
  function key(k) {
    if (k === 'Space' || k === 'KeyP') toggle()
    if (k === 'Escape' || k === 'KeyV') onClose()
    if (k === 'KeyC') $('angle').click()
    if (k === 'ArrowRight' || k === 'ArrowLeft')
      scrub(
        time +
          (k === 'ArrowRight' ? 1 : -1) / (tape.contact !== null && time >= tape.contact ? 60 : 30),
      )
    if (k === 'Home') scrub(0)
    if (k === 'End') scrub(tape.duration)
  }
  function update(dt, camera, pilot, floor, rockContact, aboveLedges, seaAt) {
    if (!playing && !dirty) return
    const prev = time
    if (playing) time = Math.min(tape.duration, time + dt * rate)
    if (time >= tape.duration) play(false)
    dirty = false
    const s = tape.sample(time)
    tape.show(pilot, s)
    const sea = tape.splash && time >= tape.splash.t ? seaAt?.(s.x, s.z) ?? tape.splash.y : 0
    frameReplay(camera, s, view, rot, elev, floor, rockContact, sea)
    const crossed = (moment) => moment != null && prev < moment && time >= moment
    if (crossed(tape.deploy)) sound.event('deploy')
    if (crossed(tape.contact)) {
      if (tape.strike) sound.balloonHit(tape.strike)
      else if (!tape.splash) sound.event('impact')
    }
    if (crossed(tape.splash?.t)) sound.event('splash')
    sound.update(s.speed, 0, playing, dt, {
      ...s,
      ...surroundings?.(s),
      replay: true,
      near: aboveLedges(s.x, s.y, s.z),
      underwater: s.y < sea,
    })
    $('replayTitle').textContent =
      'Replay · ' +
      Math.round(s.speed * 3.6) +
      ' km/h' +
      (playing ? '' : ' · ' + time.toFixed(2) + ' s')
    const label = tape.duration - start < 10 ? (t) => t.toFixed(1) + 's' : stamp
    $('stamp').textContent = label(time - start) + ' / ' + label(tape.duration - start)
    seek.value = time
    seek.style.setProperty('--played', (100 * (time - start)) / (tape.duration - start) + '%')
    seek.setAttribute('aria-valuetext', time.toFixed(2) + ' seconds')
    return s
  }
  return {
    open,
    key,
    update,
    pause() {
      play(false)
    },
    redraw() {
      dirty = true
    },
    rotate(dx, dy) {
      rot += dx
      elev += dy
      dirty = true
    },
  }
}
