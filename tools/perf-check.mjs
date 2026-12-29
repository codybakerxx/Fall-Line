// One command on Windows, Linux and macOS. Do not apply phone budgets to
// different resolutions, graphics presets or the optional texture build.
process.env.GPU_AUDIT = process.env.CHECK_ROUTE = '1'
delete process.env.VITE_KTX2
delete process.env.PLAY_OPTIONS
process.argv = [...process.argv.slice(0, 2), '--site', '0', '--size', 'phone', '--detail', 'low',
  '--script', 'tools/perf-route.mjs', '--out', 'shots/performance']
await import('./play.mjs')
