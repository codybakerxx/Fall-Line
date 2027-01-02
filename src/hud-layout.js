// Only record overrides. An untouched button still follows the game's responsive
// layout, and a player changing just its opacity never pins its position.
export const activities = {
  flight: { name: 'Wingsuit', photo: 'run-ridge-line', actions: {
    jump: 'Deploy', stunt: 'Stunt', tiltPad: 'Tilt pad',
  } },
  walk: { name: 'On foot', photo: 'storegg', actions: {
    jump: 'Jump', dive: 'Dive', ride: 'Strap in / lift', swap: 'Change gear',
  } },
  bike: { name: 'Mountain biking', photo: 'bike-black-timber', actions: {
    jump: 'Jump', stunt: 'Tricks', grind: 'Brake', ride: 'Walk', swap: 'Auto ride',
  } },
  board: { name: 'Snowboarding', photo: 'terrain-park', actions: {
    jump: 'Jump', stunt: 'Grab', grind: 'Grind', dive: 'Wings', ride: 'Walk / lift', swap: 'Change gear',
  } },
  ski: { name: 'Skiing', photo: 'the-bowl', actions: {
    jump: 'Jump', stunt: 'Grab', grind: 'Grind', dive: 'Wings', ride: 'Walk / lift', swap: 'Change gear',
  } },
}

const shared = { stick: 'Joystick', restart: 'Restart', lookBack: 'Look back', menu: 'Pause', corner: 'Map' }
export const controlsFor = key => ({ ...activities[key].actions, ...shared })
export const activityOf = run => run.mode === 'board' ? (run.gear === 'ski' ? 'ski' : 'board')
  : run.mode === 'bike' ? 'bike' : run.mode === 'air' ? 'flight' : 'walk'

const storageKey = 'fall-line.hud.v1'
const clamp = (n, min, max) => Math.max(min, Math.min(max, n))
export const limits = { size: [60, 165], opacity: [15, 100] }

// Preserve custom thumb placement from the original pair. If the controls
// were on opposite sides, choose one anchor instead of covering the pilot.
function oldTiltPad({ tiltLeft: left, tiltRight: right } = {}) {
  if (!left || !right) return left || right
  const pad = {}
  for (const prop of ['size', 'opacity']) {
    const a = left[prop], b = right[prop]
    pad[prop] = Number.isFinite(a) && Number.isFinite(b) ? (a + b) / 2 : a ?? b
  }
  const placed = [right, left].filter(p => Number.isFinite(p.x) && Number.isFinite(p.y))
  if (placed.length) {
    const [a, b] = placed
    const other = b && (a.x < .5) === (b.x < .5) ? b : a
    pad.x = (a.x + other.x) / 2
    pad.y = (a.y + other.y) / 2
  }
  return pad
}

export function readLayouts() {
  let data
  try { data = JSON.parse(localStorage.getItem(storageKey)) } catch { /* Private storage or damaged save */ }
  const saved = {}
  for (const key of Object.keys(activities)) {
    saved[key] = {}
    for (const id of Object.keys(controlsFor(key))) {
      const entry = data?.[key]?.[id] ?? (id === 'tiltPad' ? oldTiltPad(data?.flight) : null)
      if (!entry) continue
      const button = {}
      if (Number.isFinite(entry.x) && Number.isFinite(entry.y)) {
        button.x = clamp(entry.x, 0, 1)
        button.y = clamp(entry.y, 0, 1)
      }
      for (const prop of Object.keys(limits))
        if (Number.isFinite(entry[prop])) button[prop] = clamp(Math.round(entry[prop]), ...limits[prop])
      if (Object.keys(button).length) saved[key][id] = button
    }
  }
  return saved
}

// The centre is in viewport fractions. Re-clamp the entire scaled control on
// rotation, when Safari's bars change or when the corner map grows.
export function placement(base, change, bounds) {
  const scale = Math.min((change.size ?? 100) / 100,
    (bounds.right - bounds.left) / (base.width || 1), (bounds.bottom - bounds.top) / (base.height || 1))
  const halfW = base.width * scale / 2, halfH = base.height * scale / 2
  const x = clamp(change.x == null ? base.x : change.x * bounds.width, bounds.left + halfW, bounds.right - halfW)
  const y = clamp(change.y == null ? base.y : change.y * bounds.height, bounds.top + halfH, bounds.bottom - halfH)
  return { x, y, scale }
}

export function measure(el) {
  const { x, y, width, height } = el.getBoundingClientRect()
  return { x: x + width / 2, y: y + height / 2, width, height }
}

function reset(el) {
  el.style.translate = el.style.scale = el.style.opacity = ''
}

export function position(el, base, change, bounds) {
  if (!change) return reset(el)
  const { x, y, scale } = placement(base, change, bounds)
  // Keep flex slots and game feedback transforms intact. Only the actual
  // control moves, so its pointer target and graphics stay together.
  el.style.translate = (x - base.x) + 'px ' + (y - base.y) + 'px'
  el.style.scale = String(scale)
  el.style.opacity = String((change.opacity ?? 100) / 100)
}

export function arrange(ids, profile, safe) {
  const nodes = ids.map(id => document.getElementById(id))
  nodes.forEach(reset)
  const bounds = safe.getBoundingClientRect()
  const area = { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom,
    width: safe.parentElement.clientWidth, height: safe.parentElement.clientHeight }
  const bases = Object.fromEntries(nodes.map(el => [el.id, measure(el)]))
  for (const el of nodes) position(el, bases[el.id], profile[el.id], area)
  return { bases, area }
}

export function createHudLayout(stage, touch, editor) {
  const saved = readLayouts()
  const safe = document.createElement('div')
  safe.className = 'hudSafe'
  stage.append(safe)
  let current, profile, editing, last = 'flight', ids = []
  const refresh = () => {
    if (editing) editing.resize()
    else if (ids.length) arrange(ids, profile, safe)
  }
  // No layout reads in the frame loop. Observe only the customised controls
  // (including contextual buttons which may reappear or change dimensions).
  const observer = new ResizeObserver(refresh)
  function leave() {
    observer.disconnect()
    for (const id of ids) reset(document.getElementById(id))
    ids = []
    current = profile = null
    if (!touch) stage.classList.remove('touchDevice')
  }
  return {
    leave,
    get editing() { return !!editing },
    cancel() { editing?.cancel() },
    apply(run, steering) {
      const key = activityOf(run)
      if (key === current && (steering || profile === saved[key])) return
      // A thumb held through takeoff keeps its original joystick until
      // release. Apply the rest of the new activity immediately.
      const previous = profile
      leave()
      current = key
      profile = saved[key]
      if (steering && previous && previous.stick !== profile.stick) {
        profile = { ...profile }
        if (previous.stick) profile.stick = previous.stick
        else delete profile.stick
      }
      ids = Object.keys(profile)
      if (!ids.length) return
      if (!touch && ids.some(id => id === 'stick' || id in activities[key].actions)) stage.classList.add('touchDevice')
      observer.observe(safe)
      // The gear switch's default top follows the map, even when the
      // switch itself doesn't change size.
      if (profile.swap) observer.observe(document.getElementById('corner'))
      for (const id of ids) observer.observe(document.getElementById(id))
      refresh()
    },
    open(key = last) {
      if (editing) return
      leave()
      editing = editor(stage, safe, key, structuredClone(saved), (selected, draft) => {
        if (draft) {
          try { localStorage.setItem(storageKey, JSON.stringify(draft)) }
          catch { return false }
          Object.assign(saved, draft)
          last = selected
        }
        observer.disconnect()
        editing = null
        return true
      })
      observer.observe(safe)
    },
  }
}
