import { smooth } from './world.js'

// The water of the Fourteeners. Where the lakes and creeks lie comes from
// tools/mountain/highland.py; how they look and who asks for them is here.

// Colour of the deep water and how much wind gets at it.
const looks = {
  sapphire: [[0.006, 0.105, 0.2], 0.55],
  silver: [[0.012, 0.12, 0.125], 0.6],
  columbine: [[0.008, 0.095, 0.15], 0.5],
  spruce: [[0.01, 0.06, 0.055], 0.4],
  shield: [[0.01, 0.075, 0.075], 0.45],
  mirror: [[0.004, 0.02, 0.02], 0.13],
}
// How thin and clear the air is, 0 to 1. It changes slowly on the way over the crest.
export const thinAir = (x, z) => smooth(100, 1700, z - 880 * smooth(700, 2500, Math.abs(x)))
export const lakesOf = (places) => (places.high?.lakes ?? []).map((l) => [...l, ...(looks[l[0]] ?? [[0.01, 0.07, 0.08], 0.35])])

// The level of the water at a place: that of the lake he is over, or the sea.
export function waterLevels(places) {
  const lakes = (places.high?.lakes ?? []).map(([, x, z, level, rx, rz]) => [x, z, level, 1.42 * Math.max(rx, rz)])
  return (x, z) => {
    if (z > 1500) for (const [a, b, level, r] of lakes) if (Math.abs(x - a) < r && Math.abs(z - b) < r && Math.hypot(x - a, z - b) < r) return level
    return 0
  }
}
