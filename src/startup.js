// Percentages measure completed startup work, not download bytes. A saved
// game still has to unpack the terrain, build the scene and draw a frame.
export function reportLoad(percent, message) {
  const bar = document.getElementById('loadBar')
  if (percent < Number(bar.getAttribute('aria-valuenow'))) return
  bar.setAttribute('aria-valuenow', percent)
  bar.style.setProperty('--completion', percent / 100)
  document.getElementById('loadPercent').textContent = percent + '%'
  if (message && document.getElementById('recover').hidden)
    document.getElementById('progress').textContent = message
}
