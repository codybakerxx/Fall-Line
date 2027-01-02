// The shipped mountain, read from disk the way the browser reads it over HTTP.
import { readFile } from 'node:fs/promises'
import { gunzip, openWorld } from '../src/world.js'
import { addBoulders, readStone } from '../src/crags.js'
import { plantForest } from '../src/forest.js'
import { planAloft } from '../src/aloft.js'
import { planResort, touch } from '../src/resort.js'
import { touchWall } from '../src/walls.js'
import { waterLevels } from '../src/highland.js'

export async function read(name) {
  const b = await readFile(new URL('../public/world/' + name, import.meta.url))
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
}
const text = async (name) => JSON.parse(new TextDecoder().decode(await read(name)))
export const world = await openWorld(read)
export const places = await text('places.json')
world.water = waterLevels(places)
const stoneTable = await text('stone.json')
export const formations = stoneTable.formations
export async function scenery(quality = 2) {
  const stone = readStone(await gunzip(await read('stone.bin')), stoneTable)
  const boulders = addBoulders(stone, await gunzip(await read('rocks.bin')), world)
  const forest = plantForest(world, await gunzip(await read('trees.bin')), quality, places.trails)
  const plan = planResort(places, world)
  planAloft(plan.built)
  const built = touch(plan)
  const all = [stone, built, forest, { collide: touchWall(world) }, { collide: world.buried }]
  return { stone, boulders, forest, plan, built, blocked: (x, y, z) => all.some((s) => s.collide(x, y, z)) }
}
