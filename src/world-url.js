// A rock/ice index and its binary describe identical offsets. Put their
// common revision in the path, so a running tab cannot pair an old survey
// with a new offset table during a background installation.
export function coreName(name, rev) {
  return name.replace(/^(ice|stone)\.(bin|json)$/, '$1-core-' + rev + '.$2')
}
export function worldURL(name) {
  const revisions = typeof __WORLD_FILES__ === 'undefined' ? null : __WORLD_FILES__
  const version = revisions?.[name]
  const file = import.meta.env?.PROD && version ? coreName(name, version) : name
  return './world/' + file + (version && file === name ? '?v=' + version : '')
}
