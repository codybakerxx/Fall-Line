// Wait for the next finger to land before committing a pin or a zoom.
// A third tap zooms out from the original view without a jump in between.
export class MapTaps {
  constructor(apply) {
    this.apply = apply
    this.count = 0
  }
  begin(x, y) {
    clearTimeout(this.timer)
    if (this.count && Math.hypot(x - this.x, y - this.y) > 32) this.count = 0
    if (!this.count) {
      this.x = x
      this.y = y
    }
  }
  end(target) {
    const finish = () => {
      const count = this.count
      this.count = 0
      this.apply(count, this.x, this.y, target)
    }
    if (++this.count === 3) finish()
    else this.timer = setTimeout(finish, 300)
  }
  cancel() {
    clearTimeout(this.timer)
    this.count = 0
  }
}
