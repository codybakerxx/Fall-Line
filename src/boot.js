import './style.css'
import './menus.css'
import './offline.css'
import { reportLoad, earlyMenu } from './startup.js'
import { saved, supported, latest, inventory, releaseOf } from './download.js'

const byId = id => document.getElementById(id)
const launch = new URL(location.href)
const manager = launch.searchParams.has('download')
const offline = byId('offline')
let reload = false
const go = () => {
  launch.searchParams.set('download', '1')
  location.assign(launch)
}
byId('loadOffline').onclick = offline.onclick = go

// Bring up the installer without loading Three, the physics engine or the
// mountain. This also leaves memory free for the largest terrain file.
if (manager) {
  byId('loading').hidden = false
  byId('progress').textContent = 'Opening offline play'
  import('./offline.js').catch(failed)
} else {
  byId('loadOffline').hidden = false
  if (!launch.searchParams.has('site')) earlyMenu()
  reportLoad(2, 'Loading the game')
  const controlled = supported() && navigator.serviceWorker.controller
  const start = () => import('./main.js').catch(failed)
  if (controlled) {
    // Read the receipt before choosing a graphics tier when offline. Never
    // wait for the inventory or a network request to start the actual game.
    const initial = saved().catch(() => ({}))
    if (navigator.onLine) start()
    else initial.then(start)
    let checking, next = 0
    const check = (receipts, force = false) => {
      if (reload || document.hidden || checking || (!force && performance.now() < next)) return
      checking = badge(receipts).catch(() => {}).finally(() => {
        checking = null
        next = performance.now() + 15000
      })
    }
    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data === 'fall-line:updated') offerReload()
    })
    window.addEventListener('online', () => check(undefined, true))
    window.addEventListener('focus', () => check())
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) check()
    })
    check(initial)
  } else start()
}

function failed(error) {
  console.error(error)
  byId('loading').hidden = false
  byId('progress').textContent = 'Could not open Fall Line. Check your connection and try again.'
  byId('recover').hidden = false
  byId('recover').textContent = 'Retry'
  byId('recover').onclick = () => location.reload()
}

// A saved version opens immediately, even on unresponsive airport Wi-Fi.
// The small release check is independent of starting or playing the game.
function showBadge(text, glyph, description) {
  offline.querySelector('span').textContent = text
  offline.querySelector('use').setAttribute('href', '#' + glyph)
  offline.title = description
  offline.setAttribute('aria-label', description)
  offline.classList.toggle('update', text === 'Update' || text === 'Reload')
}

// Only offer a reload on the title screen. Never reset a run.
function offerReload() {
  reload = true
  showBadge('Reload', 'reset', 'Play the updated game')
  offline.onclick = () => location.reload()
}

async function badge(receipts) {
  const { ready, pending } = await (receipts ?? saved())
  if (reload) return
  if (pending) return showBadge('Resume', 'download', 'Resume download')
  if (!ready) return
  const complete = await inventory(ready, true) === ready.bytes
  if (reload) return
  if (!complete) return showBadge('Repair', 'download', 'Repair offline game')
  // A suspended Home Screen window may have missed the worker message.
  const entry = document.querySelector('script[type=module][src]')?.src
  if (entry && !ready.files.some(f => new URL(f.path, location.href).href === entry)) return offerReload()
  showBadge('Saved', 'saved', 'Offline play')
  if (!navigator.onLine || (await latest()).version === releaseOf(ready) || reload) return
  showBadge('Update', 'download', 'Update offline game')
  // A Home Screen app may have stayed open while the device was offline.
  const registration = await navigator.serviceWorker.ready
  if (!registration.installing) await registration.update()
  registration.active?.postMessage('fall-line:check')
}
