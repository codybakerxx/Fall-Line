import './hud-editor.css'
import { activities, controlsFor, limits, measure, arrange, position } from './hud-layout.js'

const $ = id => document.getElementById(id)
const glyph = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`
const options = labels => Object.entries(labels).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')
const slider = (label, [min, max]) => `
  <label class="hudSlider">${label}<output for="layout${label}"></output>
    <input id="layout${label}" type="range" min="${min}" max="${max}" step="1">
  </label>`

function palette() {
  const editor = document.createElement('section')
  editor.id = 'hudEditor'
  editor.setAttribute('aria-label', 'Customize HUD')
  editor.innerHTML = `
    <header><h2>HUD layout</h2><p>Tap to edit · Drag to move</p></header>
    <div id="layoutRing"></div>
    <div id="layoutPanel">
      <div id="layoutHandle">
        <svg viewBox="0 0 14 22" aria-hidden="true"><path d="M4 5h.01M10 5h.01M4 11h.01M10 11h.01M4 17h.01M10 17h.01"/></svg>
        <span>Move panel</span>
        <button id="layoutFold" aria-label="Collapse panel" aria-expanded="true" aria-controls="layoutBody">
          <svg viewBox="0 0 24 24"><path d="M5 12h14"/><path d="M12 5v14"/></svg>
        </button>
      </div>
      <div id="layoutBody">
        <label class="layoutSelect activitySelect">
          <select aria-label="Activity" id="layoutActivity">${options(Object.fromEntries(Object.entries(activities).map(([k, v]) => [k, v.name])))}</select>
          ${glyph('backIcon')}
        </label>
        <label class="layoutSelect">
          <select aria-label="Selected control" id="layoutControl"></select>${glyph('backIcon')}
        </label>
        ${slider('Size', limits.size)}
        ${slider('Opacity', limits.opacity)}
        <div class="layoutRow">
          <button id="layoutReset">${glyph('reset')}Reset layout</button>
          <button id="layoutUndo">Undo</button>
        </div>
        <div id="layoutError" role="alert" hidden>Couldn’t save. Enable site storage and try again.</div>
      </div>
      <footer><button id="layoutCancel">Cancel</button><button id="layoutSave">Save</button></footer>
    </div>`
  return editor
}

// Use the game's own markup and breakpoints, without the live input handlers.
// Gameplay stays in settings, including pending quality changes and pause state.
export function editHud(stage, safe, initial, draft, finish) {
  const keyboard = document.activeElement?.matches(':focus-visible')
  const original = [$('hud'), stage.querySelector('.tools')]
  const [hud, tools] = original.map(el => {
    const copy = el.cloneNode(true)
    el.replaceWith(copy)
    copy.hidden = false
    return copy
  })
  const screen = stage.dataset.screen
  const flags = ['touchDevice', 'boarding', 'onFoot', 'flying']
  const previous = flags.filter(name => stage.classList.contains(name))
  const backdrop = document.createElement('div')
  backdrop.id = 'layoutBackdrop'
  tools.before(backdrop)
  stage.dataset.screen = 'play'
  stage.classList.add('editingHud', 'touchDevice')
  $('overlay').hidden = true
  const editor = palette()
  stage.append(editor)
  const panel = $('layoutPanel'), handle = $('layoutHandle'), activity = $('layoutActivity')
  const picker = $('layoutControl'), sliders = { size: $('layoutSize'), opacity: $('layoutOpacity') }
  const history = {}
  const targets = new Set(Object.keys(activities).flatMap(key => Object.keys(controlsFor(key))))
  let key, selected, drag, bases, area, panelAt

  function close(save) {
    if (!finish(key, save ? draft : null)) {
      $('layoutError').hidden = false
      fitPanel()
      return
    }
    editor.remove()
    backdrop.remove()
    hud.replaceWith(original[0])
    tools.replaceWith(original[1])
    stage.classList.remove('editingHud', 'placingHud', ...flags)
    stage.classList.add(...previous)
    stage.dataset.screen = screen
    $('overlay').hidden = false
    $('customizeHud')?.focus({ preventScroll: true })
  }

  // Keep the selection visible even at 15% opacity. The editor ring
  // never intercepts touches or becomes part of the saved HUD.
  function highlight() {
    const box = $(selected).getBoundingClientRect()
    const ring = $('layoutRing')
    const rect = selected === 'tiltPad' || selected === 'swap' || (selected === 'corner' && map.dataset.hud !== 'hidden')
    Object.assign(ring.style, {
      left: box.left - 6 + 'px', top: box.top - 6 + 'px',
      width: box.width + 12 + 'px', height: box.height + 12 + 'px',
      borderRadius: rect ? '19px' : '1000px',
    })
    return box
  }

  function fitPanel() {
    const w = panel.offsetWidth, h = panel.offsetHeight
    const short = area.width > area.height && area.height < 545
    const at = panelAt || {
      x: short ? (area.width - w) * (area.width < 600 ? .31 : .39) : area.left + (area.width < 375 ? 4 : 10),
      y: Math.min(area.top + 116, (area.height - h) * (area.height < 515 ? .34 : .43)),
    }
    panel.style.left = Math.max(area.left, Math.min(area.right - w, at.x)) + 'px'
    panel.style.top = Math.max(area.top, Math.min(area.bottom - h, at.y)) + 'px'
  }

  // If the player drops a control behind the inspector, move the
  // inspector to the nearest free side instead of covering the result.
  function reveal(onDrop = false) {
    const box = highlight()
    const p = panel.getBoundingClientRect()
    const gap = 10
    if (box.left >= p.right + gap || box.top >= p.bottom + gap ||
        box.right <= p.left - gap || box.bottom <= p.top - gap) return
    const candidates = [
      { x: box.left - p.width - gap, y: p.y }, { x: box.right + gap, y: p.y },
      { x: p.x, y: box.top - p.height - gap }, { x: p.x, y: box.bottom + gap },
    ].filter(({ x, y }) => x >= area.left && x + p.width <= area.right &&
      y >= area.top && y + p.height <= area.bottom)
    const distance = c => Math.abs(c.x - p.x) + Math.abs(c.y - p.y)
    if (candidates.length) {
      panelAt = candidates.sort((a, b) => distance(a) - distance(b))[0]
      fitPanel()
    } else if (onDrop && !panel.classList.contains('folded')) {
      fold()
      reveal()
    }
  }

  function resize() {
    ;({ bases, area } = arrange(Object.keys(controlsFor(key)), draft[key], safe))
    fitPanel()
    if (selected && bases[selected]) highlight()
  }

  function select(id) {
    if (selected) $(selected).classList.remove('layoutSelected')
    selected = picker.value = id
    $(id).classList.add('layoutSelected')
    for (const [prop, input] of Object.entries(sliders)) {
      input.value = draft[key][id]?.[prop] ?? 100
      paintRange(input)
    }
    $('layoutUndo').disabled = !history[key].length
    reveal()
  }

  function preview(next) {
    activity.value = key = next
    history[key] ??= []
    const { photo, actions, name } = activities[key]
    $('layoutReset').lastChild.textContent = 'Reset ' + ({ bike: 'bike', board: 'board', walk: 'on foot', ski: 'skis' }[key] || 'wingsuit')
    $('layoutReset').setAttribute('aria-label', 'Reset ' + name + ' layout')
    if (!panel.classList.contains('folded')) panelAt = null
    const labels = controlsFor(key)
    backdrop.style.backgroundImage = 'url("' + new URL('./places/' + photo + '.webp', document.baseURI).href + '")'
    stage.classList.toggle('boarding', key === 'ski' || key === 'board' || key === 'bike')
    stage.classList.toggle('flying', key === 'flight')
    stage.classList.toggle('onFoot', key === 'walk')
    $('jump').querySelector('use').setAttribute('href', key === 'flight' ? '#chute' : '#hop')
    $('jump').lastElementChild.textContent = actions.jump
    $('grind').lastChild.textContent = actions.grind || 'Grind'
    $('grind').querySelector('use').setAttribute('href', key === 'bike' ? '#discBrake' : '#railSlide')
    $('stunt').querySelector('use').setAttribute('href', key === 'bike' ? '#mtbIcon' : key === 'flight' ? '#barrelRoll' : '#handGrab')
    $('stunt').lastElementChild.textContent = actions.stunt || ''
    $('dive').lastChild.textContent = actions.dive || ''
    $('ride').classList.add('bindings')
    $('ride').textContent = key === 'walk' ? 'Strap in' : 'Walk'
    $('swap').lastElementChild.textContent = key === 'bike' ? 'Auto' : key === 'ski' ? 'Snowboard' : 'Skis'
    $('swap').querySelector('use').setAttribute('href', key === 'bike' ? '#mtbIcon' : key === 'ski' ? '#snowboard' : '#ski')
    for (const id of targets) {
      $(id).hidden = !labels[id]
      if (labels[id]) $(id).setAttribute('aria-label', labels[id])
    }
    picker.innerHTML = options(labels)
    resize()
    select('jump')
  }

  function record() {
    const stack = history[key]
    if (stack.length >= 60) stack.shift()
    stack.push({ profile: structuredClone(draft[key]), selected })
    $('layoutUndo').disabled = false
  }

  function update(change) {
    const settings = draft[key][selected] ??= {}
    Object.assign(settings, change)
    position($(selected), bases[selected], settings, area)
    highlight()
  }

  function paintRange(input) {
    input.previousElementSibling.value = input.value + '%'
    input.setAttribute('aria-valuetext', input.value + '%')
    input.style.setProperty('--fill', (input.value - input.min) / (input.max - input.min) * 100 + '%')
  }

  for (const [prop, input] of Object.entries(sliders)) {
    let changing = false
    input.oninput = () => {
      if (!changing) record()
      changing = true
      update({ [prop]: +input.value })
      paintRange(input)
    }
    input.onchange = input.onblur = () => {
      if (changing) reveal()
      changing = false
    }
  }

  function draggable(el, isPanel = false) {
    el.onpointerdown = e => {
      if (drag || e.button || (isPanel && e.target.closest('button'))) return
      e.preventDefault()
      el.setPointerCapture(e.pointerId)
      if (!isPanel) select(el.id)
      const b = isPanel ? panel.getBoundingClientRect() : measure(el)
      drag = { id: e.pointerId, x: b.x, y: b.y, startX: e.clientX, startY: e.clientY }
    }
    el.onpointermove = e => {
      if (e.pointerId !== drag?.id) return
      const dx = e.clientX - drag.startX, dy = e.clientY - drag.startY
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 3) return
        drag.moved = true
        if (!isPanel) {
          record()
          stage.classList.add('placingHud')
        }
      }
      const x = drag.x + dx, y = drag.y + dy
      if (isPanel) {
        panelAt = { x, y }
        fitPanel()
      } else {
        update({ x: Math.max(0, Math.min(1, x / area.width)), y: Math.max(0, Math.min(1, y / area.height)) })
      }
    }
    el.onlostpointercapture = el.onpointerup = el.onpointercancel = e => {
      if (e.pointerId !== drag?.id) return
      if (drag.moved && !isPanel) reveal(true)
      drag = null
      stage.classList.remove('placingHud')
    }
  }

  for (const id of ['mute', 'settings', 'offline']) $(id).hidden = true
  // A real map canvas is not available before the first run. Retain the
  // player's chosen map footprint and show the folded-map symbol inside.
  const map = $('corner')
  map.innerHTML = glyph(map.dataset.hud === 'hidden' ? 'restoreCorner' : 'chartIcon')
  $('stick').firstElementChild.style.transform = ''
  for (const id of targets) {
    const el = $(id)
    el.classList.remove('loading', 'held')
    el.classList.add('layoutTarget')
    el.tabIndex = 0
    if (el.tagName !== 'BUTTON') el.setAttribute('role', 'button')
    draggable(el)
    el.onfocus = el.onclick = () => select(id)
    el.onkeydown = e => {
      const delta = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] }[e.key]
      if (!delta) return
      e.preventDefault()
      select(id)
      if (!e.repeat) record()
      const { x, y } = measure(el), step = e.shiftKey ? 10 : 1
      update({ x: (x + delta[0] * step) / area.width, y: (y + delta[1] * step) / area.height })
    }
  }
  draggable(handle, true)
  $('layoutFold').onclick = fold
  function fold() {
    const folded = $('layoutBody').hidden = !$('layoutBody').hidden
    $('layoutFold').setAttribute('aria-expanded', String(!folded))
    $('layoutFold').setAttribute('aria-label', folded ? 'Expand panel' : 'Collapse panel')
    panelAt = { x: panel.offsetLeft, y: panel.offsetTop }
    panel.classList.toggle('folded', folded)
    panel.querySelector('footer').hidden = folded
    fitPanel()
  }
  activity.onchange = () => preview(activity.value)
  picker.onchange = () => select(picker.value)
  $('layoutReset').onclick = () => {
    record()
    draft[key] = {}
    resize()
    select(selected)
  }
  $('layoutUndo').onclick = () => {
    const undo = history[key].pop()
    if (!undo) return
    draft[key] = undo.profile
    resize()
    select(undo.selected)
  }
  $('layoutSave').onclick = () => close(true)
  $('layoutCancel').onclick = () => close(false)
  preview(initial)
  if (keyboard) activity.focus({ preventScroll: true })
  return { resize, cancel: () => close(false) }
}
