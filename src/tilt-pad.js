// The first contact is neutral anywhere on the pad. Only horizontal
// displacement matters, even after the thumb leaves the visible glass.
export class TiltDrag {
  constructor() {
    this.clear()
  }

  clear() {
    this.id = null
    this.touch = false
    this.value = this.tail = 0
  }

  start(e, width, screenWidth = Infinity) {
    this.clear()
    this.id = e.pointerId
    this.touch = e.pointerType === 'touch'
    this.origin = e.clientX
    this.down = e.timeStamp
    const range = Math.max(28, Math.min(52, width * .36))
    // Near a screen edge, reach full tilt before running out of glass.
    // Keep the normal sensitivity when dragging back into the screen.
    this.left = Math.min(range, Math.max(14, this.origin - 4))
    this.right = Math.min(range, Math.max(14, screenWidth - this.origin - 4))
  }

  move(e) {
    const dx = e.clientX - this.origin
    const range = dx < 0 ? this.left : this.right
    const distance = Math.max(0, Math.abs(dx) - 3)
    this.value = distance ? Math.sign(dx) * Math.min(1, distance / (range - 3)) : 0
  }

  release(e) {
    this.move(e)
    // A quick swipe may finish entirely between display frames. Give it
    // a short, fading impulse. A sustained lean just springs back on lift.
    const remaining = Math.max(0, 1 - (e.timeStamp - this.down) / 160)
    const swipe = Math.abs(this.value) > .4 ? this.value * remaining : 0
    this.clear()
    this.tail = swipe
  }

  sample(dt) {
    if (!this.tail) return this.value
    const lean = this.tail
    this.tail = Math.sign(lean) * Math.max(0, Math.abs(lean) - dt / .16)
    return lean
  }
}
