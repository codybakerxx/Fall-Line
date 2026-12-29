// Identical geometry in authoring tools, tests and the browser. Only the
// browser needs to give input and painting a turn between batches.
export function buildNow(steps) {
  let current = steps.next()
  while (!current.done) current = steps.next()
  return current.value
}
const defer = () => globalThis.scheduler?.yield?.() ?? new Promise(done => setTimeout(done, 0))
export async function buildInSlices(steps, progress, pause = defer, clock = () => performance.now()) {
  let until = clock() + 10
  for (;;) {
    const item = steps.next()
    if (item.done) return item.value
    if (clock() < until) continue
    if (item.value !== undefined) progress?.(item.value)
    await pause()
    until = clock() + 10
  }
}
