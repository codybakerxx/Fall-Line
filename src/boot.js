import './style.css'
import './menus.css'
import './offline.css'
import { saved, supported, latest, inventory } from './download.js'

const byId = id => document.getElementById(id)
const launch = new URL(location.href)
const manager = launch.searchParams.has('download')
const go = () => {
  launch.searchParams.set('download', '1')
  location.assign(launch)
}
byId('loadOffline').onclick = byId('offline').onclick = go

// Bring up the installer without loading Three, the physics engine or the
// mountain. This also leaves memory free for the largest terrain file.
if (manager) {
  byId('loading').hidden = false
  byId('progress').textContent = 'Opening offline play'
  import('./offline.js').catch(failed)
} else {
  byId('loadOffline').hidden = false
  import('./main.js').catch(failed)
  if (supported() && navigator.serviceWorker.controller) badge().catch(() => {})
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
async function badge() {
  const { ready, pending } = await saved()
  const label = byId('offline').querySelector('span')
  const icon = byId('offline').querySelector('use')
  if (pending) label.textContent = 'Resume'
  else if (ready) {
    if (await inventory(ready) !== ready.bytes) {
      label.textContent = 'Repair'
      return
    }
    label.textContent = 'Saved'
    icon.setAttribute('href', '#saved')
    if (navigator.onLine && (await latest()).version !== ready.version) {
      label.textContent = 'Update'
      icon.setAttribute('href', '#download')
    }
  }
}
