# Fall Line performance review

Based on the release after PR #44 (`dc64af5`). Measurements below use the real game in Chromium with software WebGL. They describe memory, data transfer and rendering work. They cannot predict sustained frame rate, battery draw or heat on a particular phone or laptop.

## What a player can use

- Pick an activity as soon as the loading screen appears. The destination choices open after the first view is ready. Loading percentages describe completed work, including building the mountain.
- In **Offline**, both **Low only** and **All graphics** contain the complete playable area. A Low installation can add the other graphics presets later. Downloaded files are verified before the new version becomes active.
- In **Settings → Game**, **Battery saver** caps play at 30 displayed frames per second and reduces distant refreshes. Normal play targets 60. Riding still uses 120 simulation steps per second and crashes use 180.
- Turn on **Show frame rate** for a compact overlay. Open **Performance report** on the same settings page after a run. The median is a typical time. P95 and P99 show the times within which 95% and 99% of samples finished. The report counts stalls over 50 ms and retains up to 240 recent samples per category in memory. The draw row measures CPU submission time. GPU timing appears only with a usable graphics timer.

## Measurements

The release check measures decimal MB of script heap on Low at 390 × 844. Each route opened in a new browser page. The first two columns request collection before each sample. These are the only readings compared with the project's 380 MB opening and 330 MB open limits. The other two columns use natural collection. They illustrate how much uncollected work can accumulate. All are sampled values.

| Start | Opening, collected | Open, collected | Opening, natural | Open, natural |
| --- | ---: | ---: | ---: | ---: |
| Storegg, PR #44 | 361.0 | 314.0 | — | — |
| Storegg | 319.2 | 265.9 | 397.9 | 322.2 |
| Terrain Park | 318.1 | 266.7 | 402.0 | 329.9 |
| Ski Lodge | 318.2 | 262.8 | 374.5 | 336.2 |

The Storegg comparison saves 41.8 MB at opening and 48.1 MB with the game open. A final isolated Storegg rerun after the loading and worker revisions measured 318.2 MB opening and 265.6 MB open. The natural peak still reached 402 MB. Workers, native WebGL allocations, browser surfaces and system overhead can consume additional memory. No device memory ceiling can be inferred from these thresholds.

In a separate warmed Terrain Park restart check, document nodes and event listeners stayed at 1,269 and 155 across 20 restarts. Collected heap rose by 0.73 MB. A long session with many different destinations can behave differently.

### Scenery and downloads

The original compressed rock and ice binaries totalled 19.30 MB. The new initial binaries total 4.21 MB, a 78% reduction for those two files. Close views use 34 rock pages and 16 glacier pages totalling 9.78 MB. These numbers exclude their index files. The rendering change keeps 17,168,076 rock occupancy tests and 4,166,400 ice survey cells aligned with the source. A page can arrive late without changing collision or removing a tunnel.

The old full offline catalog was about 78.5 MB. The new catalog is approximately 73.6 MB for all graphics or 51.4 MB for Low. The difference is 18 higher-detail assets, about 22.1 MB. These totals refer to the catalog. An update may briefly need space for two copies, and the new cache can retain previous versioned files for an open game.

The camera predicts up to 1.6 seconds or 225 metres ahead. Keep a surrounding margin for quick turns. Obsolete requests are cancelled on travel. The worker unpacks optional detail and transfers the buffers. A failed worker falls back to local decoding. At most one pending page is installed per presentation. This controls page installation, while individual WebGL uploads can still vary. Recent pages get eight seconds of reuse with soft eviction thresholds of 16 MiB on Low and 32 MiB above Low. Visible detail takes precedence.

A separate production worker check fetched and decoded every detail file, with two jobs active at a time. All 50 replies passed the size or attribute checks. From posting each downloaded blob to receiving its buffers, the measured median was 20.4 ms and P95 was 75 ms with a concurrent software rendering test. The largest reply was 597,500 bytes. The two largest combined sets of compressed, raw and expanded data totalled 3.21 MB. That sum describes data sizes only. It excludes worker runtime memory and decompression scratch space.

The production catalog held 219 files. The Low pack kept 201 files. Verification included a corrupt response, an interrupted update, one missing file, an upgrade reusing the terrain and a blocked-network browser restart. The test measured output from the audio graph and reached Superpipe and the summit offline. A final integrity check verified the file contents in each pack again after the last revisions.

### Repeatable rendering route

All passes count, including offscreen passes. Compare the same five cameras at Low, 390 × 844 and device pixel ratio 1. These samples concern work submitted in a frame. A lower triangle count alone cannot establish a speedup.

| Scene | Calls before | Calls after | Triangles before | Triangles after |
| --- | ---: | ---: | ---: | ---: |
| Storegg | 163 | 163 | 1,170,249 | 1,138,227 |
| Terrain Park | 157 | 153 | 1,200,736 | 1,177,308 |
| Raven Glades | 107 | 107 | 945,220 | 919,350 |
| Blue Hall | 173 | 174 | 1,022,886 | 1,001,086 |
| Trailhead | 288 | 283 | 1,770,073 | 1,773,387 |

The texture and renderbuffer estimate was about 434 MiB on this route. It includes levels, layers and multisample storage. The 445 MiB regression guard uses the same instrumentation. Excluded items include driver padding, geometry, compositor surfaces and GPU command queues. Never add this estimate directly to the script heap measurements.

A separate High run at 390 × 844 sampled Flower Basin, Mirror Lake and Terrain Park. The instrumented storage estimate peaked at 1,025 MiB. High is still expensive. The same camera crop on Mirror Lake kept the dock, flowers and shoreline. In the central 288 × 565 pixel crop, 0.03% of pixels differed from the original by more than eight values in any RGB channel. Flower Basin measured 0.12% on the same crop. This checks those two views only.

### Decisions from the experiments

- Keep WebP by default. In a five-sheet Low test, compressed BC7 texture storage with mip levels fell from 106.67 to 26.67 MiB, but the local texture test took 884 ms versus 737 ms and the fallback files added about 3.87 MB. Other devices select other formats. Use `VITE_KTX2=1` to build the comparison.
- Keep the near and distant slopes at half-float precision. A separate square layer for the distant slope saves about 10.67 MiB on supported hardware. Two 8-bit channels introduced a worst-case normal error of 27.8 degrees. Keep that option in the harness.
- Keep the production multisampling, bloom and glass appearance. The glass trial measures browser composition with the same moving background and identical touch boxes. A faster software result does not predict Safari performance.
- Use native-resolution spray with empty corners discarded and a softer edge. A coverage estimate for a separate smaller mist pass showed that its additional composite could cost more during normal turns. This is a model, without GPU timing.
- The existing title recording is released after fading. Streaming started sooner in a muted local browser test. Keep decoded playback for the tested offline path, precise looping and transitions.

## Repeating the checks

Run each heavy browser test by itself. Set `CHROME` to the browser executable if Playwright's default Chromium is unavailable.

```sh
npm ci
npm run check:cloudflare
npm run memory -- --routes --natural --trace
npm run perf:check
node tools/offline-check.mjs --low
npm run play -- --site 31 --size phone --script tools/power-play.mjs
npm run play -- --site 31 --size phone --script tools/restart-audit.mjs
npm run play -- --site 0 --size portrait2x --script tools/perf-route.mjs
npm run play -- crash --site 0 --size phone
```

`npm run perf:check` writes a machine-readable report and seven reference images under `shots/performance/`. The first two and the fourth and fifth images are a simulation step of 1/60 second apart. Compare tree edges, snow, distant rock silhouettes and the interface. The scripted camera waits for detail before counting each view. For late-loading detail, test live travel as well. Use the same start and change one of `PLAY_OPTIONS=glass=light`, `PLAY_OPTIONS=slopes=rg8`, `PLAY_OPTIONS=msaa=2` or `PLAY_OPTIONS=halfBloom=1` at a time with the play harness. Use High for the last two.

### Visual review

Compared the flight and snowboarding images from adjacent frames with the original camera route. The first review found bright branch edges, stippling at the tree transition and hard-edged spray. Low now filters the needle masks, moderates snow highlights at partially covered edges and fades toward the solid parts of each branch. Particles have a softer rim. In a moving Raven Glades crop, the fraction of pixels with a brightness change over 80/255 fell from 10.2% in the first draft to 7.4% after revision. This diagnostic allows each 16 × 16 tile a translation of up to five pixels between frames. It includes legitimate motion and is only a check on one scene. Fine distant branches still shimmer on Low.

### Physical hardware still to check

Use iPhone Safari on Low in both orientations and the laptop RTX 4080 at High, then Ultra. Record browser, viewport, actual render resolution, whether plugged in, battery mode and session duration. Begin with a cold launch, then a warm start. Repeat the same Storegg dive to water, Raven Glades turns, Superpipe, Big Air, crash and replay. Check a rapid switch from Blue Hall to a flight start and back. Compare the same route after 15 minutes. Record medians, P95, P99, stalls over 50 ms and any resets or changes in readability. Repeat with Battery saver enabled. Confirm the Home Screen copy with the phone in airplane mode. Physical heat, real speaker quality, touch feel and operating-system memory pressure require those devices.

## Review of the 112 recommendations

Each entry records the actual approach or the experiment's outcome. Trials are distinct from default gameplay. The device check remains open.


### Opening the game

| No. | Recommendation | Result |
| ---: | --- | --- |
| 1 | Time the work behind the loading bar | User Timing marks for the activity picker, construction stages, first view, first input and optional heap readings. |
| 2 | Build the water pattern once | One shared wave map for both the sea and lakes. |
| 3 | Replace the slow terrain bounds scan | Border-aware block scans and parent reductions match all graded bounds. |
| 4 | Limit large image decodes | Low queues large decoded images against a pixel budget and releases the temporary URLs. |
| 5 | Parse the place layout once | One parsed layout feeds the resort and its grooming data. |
| 6 | Prepare the groomed runs at build time | Build the three groomed planes ahead of time, with authoring fallback. |
| 7 | Break long setup jobs into pieces | Yield to the browser between batches of houses, park features and forest blocks after 10 ms of work. Individual features, large assets and the first draw can still take longer. |
| 8 | Show an interactive activity menu earlier | The loader accepts an activity before Three starts. Snow gets its gear early. The full destination picker still waits for usable terrain. |

### Memory on the phone

| No. | Recommendation | Result |
| ---: | --- | --- |
| 9 | Pack rock collisions into bits | Pack the 17,168,076 rock tests into flags with the original threshold. |
| 10 | Avoid retaining the source buffer during packing | Production creates occupancy offline. The authoring fallback isolates the temporary view from closures. |
| 11 | Grow cliff buffers in reusable pages | Allocate cliff pages on demand, recycle and trim sustained surplus. |
| 12 | Separate glacier data from ice artwork | Store only occupied glacier runs and separate those fields from the meshes. |
| 13 | Retire unused geometry copies | Release verified static attributes after upload on the memory-saving tiers. Keep dynamic and collision arrays. |
| 14 | Reuse scratch space for mesh generation | Share cliff scratch storage, a strip canvas and impact staging. Bound retained pages. |
| 15 | Audit objects that survive a restart | A 20-restart warm check held node and listener counts steady and added 0.73 MB of script heap. |
| 16 | Share distant rock vertex storage | Share the static source between simplified distant rock representations, retaining distinct transforms. |

### World streaming

| No. | Recommendation | Result |
| ---: | --- | --- |
| 17 | Split rock visuals by detail | Keep coarse rocks and hulls loaded. Stream the largest fine shapes in 34 pages. |
| 18 | Stream the existing cave tiles | Group fine 160 m cave tiles into 16 pages. A tile without a fallback stays in the core. |
| 19 | Predict what the player will reach | Estimate a 1.6-second 3D lead, capped at 225 m, plus a halo on every side. |
| 20 | Cancel obsolete work on quick travel | Cancel obsolete requests, ignore late worker replies and retry locally after a worker fails. Share work across views. |
| 21 | Budget uploads per frame | Install at most one optional page per drawn frame. Normal uploads still depend on the visible meshes. |
| 22 | Keep a short return buffer | Keep unused regions for eight seconds with soft eviction thresholds of 16 or 32 MiB. |
| 23 | Move selected generation into workers | Inflate detail pages and expand rock vertex, lighting and index data in a worker. Fall back locally if blocked. Worker memory needs separate device profiling. |
| 24 | Separate gameplay data from regional art | Stream rock and glacier artwork separately from gameplay. Rooms use the existing worker and a revised cache. Distant building shells stay resident. |

### Textures and graphics memory

| No. | Recommendation | Result |
| ---: | --- | --- |
| 25 | Track texture cost by purpose | Audit WebGL texture storage, arrays, compressed blocks, mip chains and renderbuffers in the harness. |
| 26 | Test GPU-compressed color textures | **Trial** · Five Low color sheets can use KTX2 with WebP fallback. The test saved GPU storage but increased download size. |
| 27 | Prepack texture channels | Bake path alpha planes. Keep other opaque channels on strip decoding after larger lossless packing trials. |
| 28 | Shrink the distant slope layer | Use a square distant slope target where sampler capacity permits. Fallback uses the shared array. |
| 29 | Test lower-precision slope shading | **Trial** · The RG8 experiment had a 27.8° worst normal error. Keep 16-bit floats in play. |
| 30 | Tune detail maps independently | Tune distant filtering separately and compare five texture classes. Rider artwork stays full within its tier. |
| 31 | Ship prefiltered levels where useful | **Trial** · Supply complete prefiltered chains in the opt-in compressed color build. Alpha silhouettes stay independent. |
| 32 | Scale filtering by material | Cap filtering per material, keeping detail for grazing angles on the ground. |

### Rocks, trees and grass

| No. | Recommendation | Result |
| ---: | --- | --- |
| 33 | Cull rock groups first | Reject spatial blocks before visiting the roughly 25,400 rock instances. Preserve order. |
| 34 | Avoid per-rock temporary arrays | Write instance transforms directly into the interleaved buffer. |
| 35 | Skip forest blocks behind ridges | Require complete conservative coverage before hiding a forest block behind a ridge. |
| 36 | Reuse nearby tree selections | Reuse nearby lists over short stationary moves. Contacts and branch rebound force fresh poses. |
| 37 | Smooth distant tree density | Scale distant tree density by projected size and stable planting rank. |
| 38 | Reduce transparent foliage overlap | Trim empty tree edges, filter Low branches and use needle coverage for single-sample distance transitions. |
| 39 | Schedule cliff construction by arrival | Reorder cliff construction by approach and exposure. Reconsider on a camera reversal. |
| 40 | Cull grass patches before individual tufts | Test grass blocks for snow, stone and submersion before individual tufts. |

### Light, water and camera

| No. | Recommendation | Result |
| ---: | --- | --- |
| 41 | Skip tiny or hidden reflections | Test lake footprint, actual plane visibility and intervening ridges. |
| 42 | Keep separate terrain lists for mirrors | Keep reflected and direct terrain selections separate. |
| 43 | Shorten distant water searches | Lengthen distant deep-water ray steps while keeping shoreline samples. |
| 44 | Update shadows when something changes | Refresh nearby shadows every draw and stagger distant splits by motion and simulation time. |
| 45 | Reduce far shadow filtering first | Use four comparisons on the far split while keeping nine nearby. |
| 46 | Skip invisible blur work | Skip the extra focus samples for sharp pixels. |
| 47 | Test lighter full-screen effects | **Trial** · Two-sample antialiasing and smaller bloom are available for single-variable harness comparisons. Keep production defaults. |
| 48 | Recompute daylight only as needed | Reuse fixed daylight work and preserve changing sun strips. |

### Snow, rails and landings

| No. | Recommendation | Result |
| ---: | --- | --- |
| 49 | Reuse the previous landing prediction | Use the last crossing to skip provably clear approach samples. Interpolate the first actual crossing. |
| 50 | Share ground samples within a tick | Share exact floor, normal and height samples where layering allows. |
| 51 | Index park features by run segment | Group features by course segment and rails by occupied cells, preserving tie order. |
| 52 | Keep cosmetic work out of catch-up ticks | Keep all physics, trail births and scoring. Write the temporary track tip only for the last tick and flush once. |
| 53 | Skip snow queries outside the resort | Reject snow work outside the possible frost and groomed regions. |
| 54 | Cache fixed halfpipe cross sections | Cache fixed halfpipe mesh columns while preserving live entry and lip shapes. |
| 55 | Reuse trick and pose scratch objects | Reuse rail, nose, tail, control and pose scratch records. |
| 56 | Keep simulation and display clocks separate | Separate render cadence from 120 Hz riding and 180 Hz impact simulation. |

### Visitors, lifts and buildings

| No. | Recommendation | Result |
| ---: | --- | --- |
| 57 | Filter other riders before sampling | Filter traffic against swept route bounds before full sampling. |
| 58 | Share rider pose calculations | Reuse sampled position, pose, shadow and snow data for each visitor. |
| 59 | Stagger distant character animation | Stagger distant clothing and limb updates. Refresh immediately at close range and on replay jumps. |
| 60 | Cull lifts by visible cable section | Cull chairs in cable sections while retaining vehicle timing. |
| 61 | Batch spectators by viewing section | Group spectators in 48 m sections and stagger updates across eight phases. Keep nearby reactions live. |
| 62 | Hide interiors behind solid walls | Skip off-screen interiors and rooms concealed directly below a solid roof. Keep ambiguous window views. |
| 63 | Scale room preparation to travel speed | Bias furnishing toward approaching rooms and reject apparent teleport velocity. |
| 64 | Simplify distant trains and balloons | Remove distant spokes, connecting rods, flames and tiny flyers while keeping vehicle paths and collisions. |

### Crashes, flight and replay

| No. | Recommendation | Result |
| ---: | --- | --- |
| 65 | Reuse the crash triangle pattern | Reuse the 140 by 140 crash grid topology. |
| 66 | Prepare likely impact terrain sooner | Prepare short groups of terrain rows before likely impact. Recheck the center before reuse. |
| 67 | Reuse crash construction buffers | Reuse the staging array after the physics engine has copied the vertices. |
| 68 | Reduce camera obstruction queries | Skip provably clear terrain probes while retaining tests for suspended obstacles. |
| 69 | Skip invisible suit-panel updates | Defer invisible cloth updates. A shadow can demand the current pose. |
| 70 | Store flight recordings in chunks | Record trajectories in typed chunks. Keep exact special-event times. |
| 71 | Pool impact pose samples | Pool impact poses and joint rotations across restarts. |
| 72 | Reuse nearby collision candidates | Reuse local rock collision candidates only while the probe remains inside their conservative bounds. |

### Tracks, snow and other effects

| No. | Recommendation | Result |
| ---: | --- | --- |
| 73 | Upload only changed track rows | Upload changed row ranges including both sides of a ring wrap. |
| 74 | Skip unchanged track tips | Skip an identical temporary tip and stationary flushes. |
| 75 | Update only active spray particles | Upload new particle ranges and advance existing particles with shader time. |
| 76 | Cap tracks from other riders | Limit remote track storage and evict old tiles. |
| 77 | Group old tracks by snow tile | Batch distant ribbons locally without joining separate riders. |
| 78 | Adjust distant spray by screen coverage | Weight distant spray by projected coverage, preserving near-edge cues. |
| 79 | Stop updating invisible effects | Sleep inactive splash, celebration and debris work. Reactivate effects when seeking. |
| 80 | Reduce expensive transparent overlap | **Trial** · Rejected a separate low-resolution mist pass on coverage estimates. Discard empty corners and soften spray intersections in the native pass. |

### Menus, map and touch

| No. | Recommendation | Result |
| ---: | --- | --- |
| 81 | Slow the idle title scene | Slow idle title animation while polling for input. Saver lowers idle cadence further. |
| 82 | Paint the joystick once per frame | Coalesce stick drawing while retaining the underlying touch path. |
| 83 | Separate layout reads from writes | Read viewport dimensions at resize and group map measurements before HUD changes. |
| 84 | Update numbers at useful precision | Cache rounded numbers and reuse the number formatter. Leave gates and warnings responsive. |
| 85 | Cache the map’s vector overlays | Reuse vector paths by map scale and position, keeping moving symbols live. |
| 86 | Defer work for the hidden corner map | Avoid route work while collapsed. Start readback on demand. |
| 87 | Measure the cost of glass controls | **Trial** · Compare full and light glass over identical moving backgrounds in the harness. Preserve the original controls by default. |
| 88 | Reduce blur work while moving the 3D map | Reduce blur samples during a diorama gesture and restore them when stationary. |

### Sound and battery life

| No. | Recommendation | Result |
| ---: | --- | --- |
| 89 | Avoid scheduling unchanged audio controls | Suppress unchanged gain, filter, rate and pan targets. |
| 90 | Slow distant ambience calculations | Reuse distant ambient-source calculations. Close contacts still respond immediately. |
| 91 | Limit retained sound recordings | Expire quiet recordings after 20 seconds and budget inactive optional recordings at 4 MiB. |
| 92 | Compare streaming the title track | **Trial** · Compare muted media startup with decoded title playback. Keep the tested offline Web Audio path and release after the menu. |
| 93 | Pool short-lived audio processing nodes | Reuse up to 24 disconnected processing chains. Clear stale ramps and preserve one-shot sources. |
| 94 | Audit muted and background states | Limit hidden, muted and preview work. Ignore obsolete sound loads. |
| 95 | Offer a battery-saver mode | Add persistent Battery saver in Settings. Limit live play to 30 presentations per second. |
| 96 | Adapt to sustained slowdowns | Reduce distant reflection and shadow frequency after sustained slow frames and restore them gradually. |

### Downloads and offline play

| No. | Recommendation | Result |
| ---: | --- | --- |
| 97 | Offer a Low-only offline pack | Offer verified Low and Full downloads. Upgrade by downloading the 18 omitted assets. |
| 98 | Split optional features from the first script | Split the atlas, diorama, HUD editor and sound preview code. Warm likely tools after the menu opens. |
| 99 | Prioritize downloads by destination | Prioritize the terrain, rig and selected winter gear. Fetch destination thumbnails lazily. |
| 100 | Separate physics download from preparation | Fetch the physics module early. Prepare the engine after releasing survey staging memory. |
| 101 | Make world assets independently cacheable | Version world URLs independently. Give each core index and binary pair a shared revision in its filename. |
| 102 | Reduce repeated offline inventory checks | Coalesce badge checks and short-lived inventory lookups. Repairs still verify bytes. |
| 103 | Package large files in stable pieces | Use stable, individually hashed rock and ice pages. Keep the previous generation accessible after an update. |
| 104 | Tune download concurrency for weak networks | Adjust parallel downloads for weak or metered connections. Serialize heavy transfers and retain verified work. |

### Performance tests and settings

| No. | Recommendation | Result |
| ---: | --- | --- |
| 105 | Measure slow frames alongside average FPS | Show frame percentiles and stalls, with a detailed Settings report when the frame counter is on. |
| 106 | Expand the phone memory check | Measure clean launches of Storegg, Terrain Park and Ski Lodge, with separate natural and forced collection runs. |
| 107 | Benchmark the same routes on real hardware | **Device** · Prepared reproducible routes and on-device measurements. Physical iPhone and RTX laptop tests remain open. |
| 108 | Distinguish processor and graphics limits | Separate CPU simulation, scene setup and submission. Sample the GPU asynchronously when available. |
| 109 | Stabilize automatic resolution | Ignore brief stalls, allow a cooldown and restore an interrupted or ineffective resolution probe. |
| 110 | Protect the first use of special effects | Use idle slots to prepare likely snow, canopy, splash and impact debris shaders where parallel compilation is exposed. |
| 111 | Set a repeatable release check | Check five reference scenes, asset sizes and WebGL storage. Store a machine-readable comparison with the frames. |
| 112 | Change one setting at a time | **Trial** · Isolate glass, slope precision, antialiasing, bloom and KTX2 changes with harness or build switches. |
