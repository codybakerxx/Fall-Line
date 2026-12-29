// Each survey or artwork file gets its own revision. Same-name resources in
// older offline packs still resolve by pathname inside the service worker.
export function worldURL(name) {
  const revisions = typeof __WORLD_FILES__ === 'undefined' ? null : __WORLD_FILES__
  const version = revisions?.[name]
  return './world/' + name + (version ? '?v=' + version : '')
}
