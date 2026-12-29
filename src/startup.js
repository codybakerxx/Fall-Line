// Percentages measure completed startup work, not download bytes. A saved
// game still has to unpack the terrain, build the scene and draw a frame.
export function reportLoad(percent, message) {
  const bar = document.getElementById('loadBar')
  if (percent < Number(bar.getAttribute('aria-valuenow'))) return
  if (percent >= 46 || message) milestone(percent + (message ? ' ' + message : ''))
  bar.setAttribute('aria-valuenow', percent)
  bar.style.setProperty('--completion', percent / 100)
  document.getElementById('loadPercent').textContent = percent + '%'
  if (message && document.getElementById('recover').hidden)
    document.getElementById('progress').textContent = message
}

// Exposed through User Timing in browser inspectors. Only startup milestones
// are recorded so a long session never grows the list. Heap data is optional.
export function milestone(name) {
  const heap = performance.memory?.usedJSHeapSize
  performance.mark?.('Fall Line / ' + name, { detail: heap ? { heap } : null })
}

export function earlyMenu() {
  const group = document.getElementById('earlyMenu')
  group.hidden = false
  group.onclick = e => {
    const button = e.target.closest('button')
    if (!button) return
    for (const choice of group.querySelectorAll('button')) {
      choice.setAttribute('aria-pressed', choice === button && choice.getAttribute('aria-pressed') !== 'true')
    }
  }
  milestone('activity menu')
}
export const earlyChoice = () => document.querySelector('#earlyMenu [aria-pressed=true]')?.value
