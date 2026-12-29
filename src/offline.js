import { download, inventory, latest, removePack, saved, supported, packFor, releaseOf } from './download.js'

const $ = id => document.getElementById(id)
const pane = $('downloads'), action = $('packAction'), play = $('packPlay'), remove = $('packRemove')
const mb = size => (size / 1e6).toFixed(1)
let active, installed, target, usable, removeTimer, full, low, checks = 0
const choices = document.createElement('div')
choices.id = 'packChoices'
choices.setAttribute('role', 'group')
choices.setAttribute('aria-label', 'Graphics available offline')
choices.hidden = true
choices.innerHTML = '<button id="packLow">Low only<small></small></button><button id="packFull">All graphics<small></small></button>'
pane.querySelector('.packTrack').before(choices)
$('packLow').onclick = () => choose(low)
$('packFull').onclick = () => choose(full)
const url = new URL(location.href)
url.searchParams.delete('download')
const home = () => location.replace(url)
$('packClose').onclick = play.onclick = home
$('loading').hidden = true
pane.hidden = false
document.title = 'Offline play · Fall Line'
const app = navigator.standalone || matchMedia('(display-mode: standalone)').matches
const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const tip = $('packTip')
if (apple && !app) document.querySelector('.packButtons').before(tip)

function show(state, status, help, button = '', icon = 'download') {
  if (app) tip.textContent = 'Open this icon to play. Test it once in airplane mode before you leave.'
  else if (!apple) tip.textContent = 'Reopen this address in this browser to play. Test it once in airplane mode before you leave.'
  else tip.textContent = state === 'idle'
    ? 'Want a Home Screen icon? In Safari, tap Share → Add to Home Screen first. Open the icon, then download there.'
    : 'This copy stays in this browser. A Home Screen icon needs its own download.'
  pane.dataset.state = state
  choices.hidden = state !== 'idle' || !low
  $('packStatus').textContent = status
  $('packHelp').textContent = help
  action.hidden = !button
  action.disabled = false
  action.querySelector('span').textContent = button
  action.querySelector('use').setAttribute('href', '#' + icon)
  play.hidden = !usable || !!active
  play.className = button && state !== 'ready' ? 'soft' : 'hot'
  action.className = state === 'ready' ? 'soft' : 'hot'
  remove.hidden = !!active || !(installed || state === 'paused' || state === 'error' || state === 'ready')
}

async function choose(pack) {
  if (active || !pack) return
  target = pack
  $('packLow').setAttribute('aria-pressed', pack === low)
  $('packFull').setAttribute('aria-pressed', pack === full)
  $('packLow').querySelector('small').textContent = mb(low.bytes) + ' MB'
  $('packFull').querySelector('small').textContent = mb(full.bytes) + ' MB'
  const help = pack === low
    ? 'Save ' + mb(full.bytes - low.bytes) + ' MB now. You can add higher detail later on Wi-Fi.'
    : 'Every graphics setting. Keep this screen open until the game is ready offline.'
  show('idle', 'Save for offline play', help, 'Download game')
  meter(0, pack.bytes)
  const done = await inventory(pack).catch(() => 0)
  if (!active && target === pack && pane.dataset.state === 'idle') meter(done, pack.bytes)
}

function meter(done, total, file = '', complete = false) {
  const fraction = total ? Math.min(complete ? 100 : 99.9, 100 * done / total) : 0
  $('packProgress').value = fraction
  $('packPct').textContent = total ? Math.floor(fraction) + '%' : ''
  $('packBytes').textContent = total ? mb(done) + ' / ' + mb(total) + ' MB' : ''
  $('packSize').textContent = total ? mb(total) + ' MB' : ''
  $('packFile').textContent = complete ? 'Saved on this device' : file.startsWith('world/') ? 'Mountain terrain'
    : file.startsWith('places/') ? 'Starting locations' : file.startsWith('pilot') || file.includes('.glb') ? 'Riders and gear'
    : file ? 'Game files' : ''
}

function ready() {
  meter(installed.bytes, installed.bytes, '', true)
  if (installed.pack !== 'low') {
    show('ready', 'Ready offline', 'All graphics are saved. Reopen Fall Line here without Wi-Fi.')
    return
  }
  const upgrade = navigator.onLine && full?.version === releaseOf(installed)
  target = upgrade ? full : installed
  show('ready', 'Ready offline', upgrade
    ? 'Low graphics are saved. Add the other settings without downloading the mountain again.'
    : 'Low graphics are saved. Connect to Wi-Fi to add the other settings.',
    upgrade ? 'Add all graphics · ' + mb(full.bytes - installed.bytes) + ' MB' : '')
}

function failure(error) {
  if (error.name === 'QuotaExceededError') return 'Free up space on this device, then resume the download.'
  if (error.name === 'SecurityError' || error.name === 'NotAllowedError') return 'Allow site storage in a regular browser window, then retry.'
  if (error.message?.startsWith('A download') || error.message?.includes('offline play')) return error.message
  return 'Check your connection and retry. Completed files stay on this device.'
}

async function check() {
  if (!supported()) {
    show('unsupported', 'Offline play unavailable', 'Open this link in a regular Safari or Chrome window over HTTPS.')
    return
  }
  const current = ++checks
  choices.hidden = true
  full = low = null
  action.hidden = play.hidden = remove.hidden = true
  pane.dataset.state = 'checking'
  $('packStatus').textContent = 'Checking downloads…'
  try {
    const { ready: existing, pending } = await saved()
    if (current !== checks) return
    installed = existing
    usable = !!existing && !!navigator.serviceWorker.controller && await inventory(existing) === existing.bytes
    if (current !== checks) return
    // On flaky Wi-Fi let a saved copy launch while we check for an update.
    if (usable && !pending) {
      if (!navigator.onLine) return ready()
      meter(existing.bytes, existing.bytes, '', true)
      show('checking', 'Checking for updates…', 'You can play your saved game now.')
    }
    let remote
    if (navigator.onLine) {
      try { remote = await latest() } catch { /* A complete local copy still works. */ }
    }
    if (current !== checks) return
    full = remote
    if (remote && (!existing || existing.pack === 'low' || pending?.pack === 'low')) {
      const small = await packFor(remote, true)
      if (current !== checks) return
      if (small.pack === 'low') low = small
    }
    const preferLow = (pending ?? existing)?.pack === 'low'
    target = (preferLow && low) || remote || pending || existing
    if (!target) {
      meter(0, 0)
      show('unavailable', 'Connect to download', 'Join Wi-Fi to check the game size and save it here.', 'Retry')
      return
    }
    if (usable && target.version === existing.version) return ready()
    if (!pending && !installed && low) return choose(full)
    const done = await inventory(target)
    if (current !== checks) return
    meter(done, target.bytes)
    if (pending?.version === target.version) {
      show('paused', 'Download paused', (target.pack === 'low' ? 'Low only. ' : 'All graphics. ') + 'Finished files will be checked and reused.', 'Resume download')
    } else if (usable) {
      show('update', 'Update available', 'Your saved game works offline until the update is complete.', 'Update game')
    } else if (installed) {
      show('repair', 'Incomplete download', 'Reconnect to restore the missing files before you travel.', 'Repair download')
    } else {
      show('idle', 'Save for offline play', 'Download on Wi-Fi and keep this screen open until it says Ready offline.', 'Download game')
    }
  } catch (e) {
    show('unavailable', 'Cannot access storage', failure(e), 'Retry')
  }
}

action.onclick = async () => {
  if (active) {
    active.abort()
    action.disabled = true
    return
  }
  resetRemove()
  if (!target || pane.dataset.state === 'unavailable') return check()
  active = new AbortController()
  navigator.storage?.persist?.().catch(() => {})
  show('saving', 'Downloading', 'Keep this screen open. You can pause and resume at any time.', 'Pause', 'pause')
  let complete = false
  try {
    if (navigator.onLine && (await saved()).pending) {
      full = await latest(active.signal)
      target = await packFor(full, target.pack === 'low')
    }
    // Hundreds of network chunks can arrive between paints. Only update
    // the visible meter for the latest one. Never overwrite pause or error.
    let frame, latestBytes, latestPath
    const paint = () => {
      frame = null
      meter(latestBytes, target.bytes, latestPath)
    }
    try {
      await download(target, active.signal, (done, total, path) => {
        latestBytes = done
        latestPath = path
        frame ??= requestAnimationFrame(paint)
        if (done === total && $('packStatus').textContent !== 'Checking files…') $('packStatus').textContent = 'Checking files…'
      })
    } finally {
      if (frame != null) cancelAnimationFrame(frame)
    }
    installed = target
    usable = true
    complete = true
  } catch (e) {
    const paused = active.signal.aborted
    active = null
    meter(await inventory(target).catch(() => 0), target.bytes)
    if (paused) show('paused', 'Download paused', 'Resume here when you’re ready.', 'Resume download')
    else show('error', 'Download interrupted', failure(e), 'Retry download')
  } finally {
    active = null
  }
  if (complete) ready()
}

remove.onclick = async () => {
  if (!removeTimer) {
    remove.textContent = 'Tap again to remove game files'
    removeTimer = setTimeout(resetRemove, 5000)
    return
  }
  resetRemove()
  ++checks
  action.disabled = remove.disabled = play.disabled = true
  try {
    await removePack()
    installed = target = null
    usable = false
    meter(0, 0)
    await check()
  } catch (e) {
    show('error', 'Could not remove download', failure(e), 'Retry')
  } finally {
    action.disabled = remove.disabled = play.disabled = false
  }
}
function resetRemove() {
  clearTimeout(removeTimer)
  removeTimer = null
  remove.textContent = 'Remove download'
}
window.addEventListener('pageshow', e => {
  if (e.persisted && !active) check()
})
window.addEventListener('online', () => {
  if (!active && pane.dataset.state !== 'idle') check()
})
if (supported()) navigator.serviceWorker.addEventListener('message', event => {
  if (event.data === 'fall-line:updated' && !active) check()
})
check()
