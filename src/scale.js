// The page itself never zooms. Safari on a phone ignores the viewport's
// `user-scalable=no`, so a double tap or a pinch could blow the page up with no
// way back. Every way in is shut here, and if it happens all the same the page
// goes back to its size by itself.
export function keepScale(doc = document, view = window.visualViewport) {
  const stop = (e) => e.cancelable && e.preventDefault(),
    active = { passive: false }
  for (const name of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) doc.addEventListener(name, stop, active)
  // Two fingers belong to the game, which reads them as pointers.
  doc.addEventListener('touchmove', (e) => e.touches.length > 1 && stop(e), active)
  let last = -1e9,
    x = 0,
    y = 0
  doc.addEventListener(
    'touchend',
    (e) => {
      const t = e.changedTouches[0],
        again = e.timeStamp - last < 400 && Math.hypot(t.clientX - x, t.clientY - y) < 60
      last = e.timeStamp
      x = t.clientX
      y = t.clientY
      // Buttons keep their click. They do not zoom, see `touch-action`.
      if (again && !e.target.closest?.('button,input,a,label')) stop(e)
    },
    active,
  )
  const meta = doc.querySelector('meta[name=viewport]'),
    usual = meta?.content
  let busy = false
  view?.addEventListener('resize', () => {
    if (busy || !meta || view.scale < 1.01) return
    busy = true
    // Writing the limits anew makes Safari apply them.
    meta.content = usual.replace('maximum-scale=1', 'maximum-scale=1.0001')
    setTimeout(() => {
      meta.content = usual
      busy = false
    }, 80)
  })
}
