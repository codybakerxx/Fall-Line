// Counterclockwise from the right. A short tap is a barspin. Keeping the octants
// in one place makes keyboard, right stick and a thumb swipe interchangeable.
export const swipes = ['Tailwhip', 'Tabletop', 'Superman', 'No-hander', 'Barspin', 'Can-can', 'X-up', 'Tuck']
export function moveFor(x, y) {
  return swipes[(8 + Math.round(4 * Math.atan2(y, x) / Math.PI)) % 8]
}

export class BikeControls {
  constructor() { this.clear() }
  clear() {
    this.trick = this.selected = ''
    this.pad = this.modifier = this.key = this.keyMove = false
    this.arrows = this.stick = false
    this.balance = this.pressure = 0
  }
  start(braking, e, size) {
    const origin = { x: e.clientX, y: e.clientY, size: Math.max(48, size) }
    if (braking) {
      this.brakeOrigin = origin
      this.pressure = 1
    } else {
      this.trickOrigin = origin
      this.selected = ''
    }
  }
  move(braking, e) {
    const origin = braking ? this.brakeOrigin : this.trickOrigin
    const dx = (e.clientX - origin.x) / origin.size, dy = (origin.y - e.clientY) / origin.size
    if (braking) {
      // A small amount of hysteresis stops a brake drag chattering between
      // balance and braking over the threshold.
      this.balance = Math.abs(dy) > (this.balance ? .24 : .38) ? -Math.sign(dy) : 0
      this.pressure = this.balance ? 0 : 1
    } else if (Math.hypot(dx, dy) > .21) this.selected = moveFor(dx, dy)
  }
  end(braking, cancelled) {
    if (braking) this.balance = this.pressure = 0
    else {
      if (!cancelled) this.trick = this.selected || 'Barspin'
      this.selected = ''
    }
  }
  keyboard(press) {
    if (press('ShiftLeft', 'ShiftRight')) {
      this.key = true
      const x = press('ArrowRight') - press('ArrowLeft'), y = press('ArrowUp') - press('ArrowDown')
      this.trick = x || y ? moveFor(x, y) : ''
      this.arrows = true
    } else if (this.key) {
      this.key = false
      if (!this.keyMove) this.trick ||= 'Barspin'
      this.keyMove = false
    }
  }
  // Releasing the modifier before centring the stick should never cause
  // a camera flick or turn a queued tailwhip into a hard right turn.
  usingStick(pad) {
    if (pad.bumper || (pad.mask & 4)) this.stick = true
    else if (!pad.rx && !pad.ry) this.stick = false
    return this.stick
  }
  usingArrows(press) {
    if (!press('ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp')) this.arrows = false
    return this.key || this.arrows
  }
  sample(b, stroke, turn, forward, press, pad) {
    const modifier = pad.bumper
    if (modifier && !this.modifier) this.pad = false
    if (modifier && !this.pad) {
      const x = pad.rx, y = -pad.ry
      if (Math.hypot(x, y) > .45) {
        this.trick = moveFor(x, y)
        this.pad = true
      }
    }
    if (!modifier && this.modifier && !this.pad) this.trick = 'Barspin'
    this.modifier = modifier
    const balance = this.balance || press('KeyQ') - press('KeyE') || ((pad.mask & 4) ? Math.sign(pad.ry) : 0)
    const brake = balance ? 0 : Math.max(this.pressure, press('KeyG'), -pad.tilt)
    const jumping = stroke.owner === b
    const preload = jumping && stroke.release ? Math.max(.1, b.load, stroke.boost) : 0
    if (preload) stroke.release = false
    const trick = this.trick
    if (trick && this.key) this.keyMove = true
    this.trick = ''
    // A rider can still jump and trick on cruise. Brake or deliberately
    // steer out to take control, but never cancel from a midair flip.
    const fork = b.line || b.option
    const takingLine = fork && -turn * fork.side > 0 && b.escape < .72
    const auto = b.auto && (b.air || !(brake || balance || forward < -.2 || (Math.abs(turn) > .72 && !takingLine)))
    return { turn, forward, brake, balance, absorb: jumping && stroke.active && stroke.trick, load: jumping && stroke.active && !stroke.trick, preload, trick, auto: !!auto }
  }
}

export function bikeHelp(touch, pad) {
  const controls = pad ? ['Left stick', 'LT', 'A', 'LB + right stick', 'X + right stick', 'D-pad up', 'B']
    : touch ? ['Left stick', 'Brake', 'Jump', 'Swipe Tricks', 'Slide Brake', 'Double-tap rider', 'Walk']
    : ['W A S D', 'G', 'Space', 'Shift + arrows', 'Q / E', 'Z', 'V']
  const [stick, brake, jump, trick, balance, auto, walk] = controls
  return [
    ['Pedal / steer', stick], ['Choose a fork', 'Steer toward the arrow'], ['Leave trail', 'Hold a hard turn'], ['Skid', brake + ' + steer'],
    ['Wheelie / stoppie', balance + (pad || touch ? ' ↓ / ↑' : '')],
    ['Jump', 'Hold ' + jump + ' then release'], ['Soften landing', 'Hold ' + (touch ? 'Absorb' : jump) + ' before landing'], ['Flip / spin', 'Steer in the air'],
    [trick, '8 directions'], ['Barspin / tailwhip', '← / →'], ['Superman / X-up', '↑ / ↓'],
    ['No-hander / tabletop', '↖ / ↗'], ['Can-can / tuck', '↙ / ↘'],
    ['Auto ride', auto], ['Stop and walk', walk],
  ]
}
