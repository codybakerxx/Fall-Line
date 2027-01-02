# Handoff

Where the game stands, for whoever carries on: Claude, Codex or Cody. The rules for working together are in [AGENTS.md](../AGENTS.md). **Update this page at the end of every change**, so that it always describes `main`.

*Last updated 1 January 2027 for mountain biking in #51.*

## Right now

- Main is [#50](https://github.com/codybakerxx/Fall-Line/pull/50) (`2533328`). Review [#51](https://github.com/codybakerxx/Fall-Line/pull/51) on `codex/downhill`. A merge publishes to the main site.
- Open `?bike=2` for Black Timber, `?bike=1` for Fjord Flow and `?bike=0` for Ridge Runner. Bike, Walk and the pause menu switch equipment. A dry map pin offers a free ride. The trail log follows the outing across equipment changes. Only an uninterrupted manual ride from the gate qualifies for best time.
- Keep the 120 Hz wheel contacts on the drawn trail triangles. The 74 timber features include 21 optional lines. Tapping toward the arrow selects a line. Holding a hard turn releases assistance. Auto can still take a fork. Recheck all three routes with traffic after changing speeds, nearby trees, rock or trail geometry.
- The bike and rider share one joint texture. Keep the foot offsets, shock pivot, elbow and shoulder clearance tests in sync when changing the model. Draw the tyre and rider shadows on the raised trail. The flight replay has no independent bicycle track, so bike rides and crashes skip replay.
- Ran 672 tests, the [phone ride and full-resolution trail pictures](playtest.md#mountain-biking), all 66 screen sizes, memory and the five Low performance scenes. Black Timber gave 155 for a sketchy Superman and 345 with Absorb. Inspected adjacent frames, helmet view, fork selection, the beam shadow, a gate crash, Get up, the mixed trail log and map search. The Low phone ride reached 406 MiB of estimated graphics storage. The automated audio checks cover levels and mute behaviour.
- Still judge handling, controller mapping, tyre and freehub balance, battery use and frame pacing on real hardware. Start at Black Timber and try the first lip both with and without Absorb. On Ridge Runner ride the first narrow beam. Check the cliff bridge on Fjord Flow.

## Mountain motion in #50

- At Fjord village, check the dirt jump by the stone arch, Utsikten's plant shelf and both run-ups to the barn. Walking, wingsuit contact, ragdoll ground and bike routes now share the drawn trail triangles. Keep the gable filler separate from the overhang, and the church tower separate from its tapered spire. Otherwise an open loft can become solid or boots can go through the roof edge. Keep the recovery controls in both the screen switch and the final impact tick. Get up requires dry support and space to stand. Ski and board falls still use automatic recovery.
- Running advances by actual distance travelled. The rider rigs follow the wheels, pedals and bindings. Keep crossing events on the replay clock and draw the cabin occupants and their shadows in the same rocking frame as the floor. The trail riders have authored routes and a reaction to the player. The bike sweep covers the body, bike and wheels but does not simulate parachute fabric catching a wheel.
- Ran the [ground and traffic checks](playtest.md#dirt-buildings-and-mountain-traffic), gondola, foot, house and Storegg crash through replay. Checked the first settled frame at 390 × 658 without pausing, consecutive barn jumps and rider frames, and the 66-screen HUD check. The first crash run exposed a missing recovery import, fixed before the successful rerun. The 629 tests include checks of all four spire faces, the ragdoll mesh and a wingtip strike that clears the torso. Keep the flyby check on the local building grid. It reuses the pose from lift contact, including bank and roll. The Low phone route reached 422 MiB estimated WebGL storage against 432 MiB. Keep the budget intact. The trees above cabin 33 store their terrain offsets in the existing species attribute. The low four bits still select the species. The upper bits lower the distant images as 20 m and 40 m terrain replaces a detailed crest. Keep the physical root at the survey height.
- Still check sound, frame pacing, stride feel and the newly adjacent Reset and Pause targets on a physical phone. Look at the boot planting on sharp crests and how traffic brakes when someone waits at a landing. Close-up faces remain simplified behind goggles.

## Terrain and lift in #49

- All four presets now have grass, wind, low leaves, flowers, ground debris and boot pressure. Keep the root hashes in `ground.js` and `turf.js` together. Match the trail lookup in `soil.js` to the shader and release the large path image on Low and Medium. The dirt on jumps uses the same scans as the trail. Only High and Ultra shift close gravel with viewing angle. Refreshed the Fjord village and Flower basin menu shots.
- The lift uses one set of spans and cabin poses for drawing, contact and replay. Keep the radius at 26 mm and tune distant visibility separately. Generic movement uses `resort.offLift` so the 120 Hz sweep can handle the moving doors, harness, board and skis. In `addCabins`, mirror the leaf before uploading it. Keep the window posts and hanger braces shared between the mesh and contact geometry. Station ramps and cabin thresholds still rely on the walking floor solver. Ragdolls use local Rapier bodies on the 180 Hz clock. Keep each snag's clock and initial contact together when seeking.
- Checked the alpine and lift passes, a first-person walk, four consecutive Storegg flight frames, both directions of the cable, a deployment snag, a moving car, and boarding through the middle station to the top on touch controls. The rope tests include 59,008 glances and as many near misses at 155 m/s. The Low phone route reached 422 MiB of estimated textures and renderbuffers against a 432 MiB budget. Avoid another resident map.
- Next, check a sustained flight and walk on a physical iPhone. Watch the thin grass against snow, the cable against the sunlit slope and the handoff to replay after catching a line. The wing uses grouped lines and an animated collapse. Decorative paragliders and the separate open chairlifts do not use the player's gondola solver. See [playtest notes](playtest.md) for the automated scenes.

## Tilt and glass in #48

- The tilt pad, action buttons, joystick and top controls (including Settings) now share the same glass in `src/style.css`. Use `button.glass` for standalone controls over scenery. Keep the moving joystick handle free of a second backdrop filter and keep shadows on the icons for snow. The map toggle has a separate glass face inside its 44px target. The contrast and reduced transparency preferences give these controls a darker backing. `tools/hud-layout.mjs` checks the shared styles and high contrast in addition to size and placement.
- In wingsuit and canopy flight, the glass tilt pad replaces the two side buttons. At 430 × 725 the controls are centred at x=359, with Deploy at y=288, the pad at y=456 and Stunt at y=593. Both the glass and the input surface span the marked 89 × 146 rectangle. Only the inner glass has rounded corners so touches anywhere in the rectangle work. The pad contracts to fit smaller screens and stays in the same slot after the canopy inflates. Earlier notes about the pair describe older builds.
- `src/tilt-pad.js` measures horizontal travel from the original contact and handles quick swipes between frames. Keep the input separate from the stick, pitch, steering and free look. Only the owning pointer can release it. Clear the drag and any swipe on deployment, interruption or screen change. The existing flight solver sets the lean limits and return speed.
- `fall-line.tiltSide` still sets the default side. The HUD editor uses a single `tiltPad` override. Existing customised pairs migrate on read. A saved position takes precedence over the side switch until the player resets the wingsuit layout.
- The 66-screen layout check and focused gesture, flight and HUD tests passed. At Storegg the stick and tilt pad worked together. After switching from touch to keyboard, the minimap focus ring follows the visible toggle inside the tap target. Exercise `tools/thumbs.mjs`, `tools/trial-ui.mjs` and `tools/hud-editor.mjs` with the play harness. Check thumb reach with Safari bars and edge gestures on a real iPhone, especially when steering and tilting together.

## Collision and water in #47

- Movement checks the path between physics ticks. Built boxes and roof skins use exact segment intersections. Natural obstacles use samples at most 12 cm apart. Keep `blocked.sweep` bound before creating the ride. The park is ground for walkers, so they cannot climb the back of a jump as if every tick were another stair. The pipe still has its own ride solver.
- Crashes sample the drawn jumps and add nearby wall and glacier contact faces. The local obstacle window follows a long fall. A sweep of the posed limbs and gear starts on the exposed side of the struck face. The closest Storegg patches get priority in the next frame. Keep the two slack limits across the flight suit's leg wing. A 58 m/s head-on impact could otherwise separate the boots by over 1.6 m. The snow gear uses existing rendered meshes. The board stays bound, skis can release and gear transforms are stored only on snow impacts. The three-second recovery check must wait for support.
- Loose stones are seated against both the survey and the near rendered terrain. Only distant copies follow the coarser terrain transitions. Keep their collision coordinates independent of camera distance. Checked 22,304 loose stones per preset. Large formations and overhangs still need visual inspection when changing the survey.
- Walkers measure water depth at the boots. `world.wadeLevel` queries stream triangles and skips waterfall curtains. Keep it separate from the in-flight landing level. Lakes and the fjord reveal the bed and the moving legs in shallow water. Six pooled footfalls supply all wake shaders. The stream probes retain about 1.5 MiB of vertex data on Low and Medium. No new texture, render target or vibration permission.
- Reproduce with `npm run play -- --site 51 --script tools/contacts.mjs --size desktop --detail low`. It checks shallow and knee-deep walking, both sports into Big Air, snow replay and successive impact frames below Storegg. Also ran `crash water` from Storegg and reviewed High game captures at the lake, park and cliff. Refreshed the Storegg and Mirror Lake menu pictures.
- The Low phone run measured 321.2 MB opening and 258.4 MB open after collection. All five scenes passed `npm run perf:check`, with a 422 MiB peak texture and renderbuffer estimate. The browser used software WebGL. Check real iPhone heat, audio, frame pacing, the feel of turning in a stream, glancing collisions and any brief helmet occlusion behind the pack.

## Storegg approach in #46

- Merged into main as `ca209bf`. Its release used offline version `dc5df246e621`.
- A resolution change used to clear the visible canvas after drawing, even when the game was about to skip a frame. Queue quality decisions and let `fitForDraw()` resize the buffer just before drawing. Pause, battery saver and context restore use the same path.
- Trees use filtered crowns over the original woodland survey. Keep the atlas edge guard tied to the capped texture gradient. Use projected width for fractional pixel coverage. The per-species model limits must agree between the trunks, boughs and distant photographs, even when a full aspen grove fills the buffers. Each tree gets its thinning threshold from a stable hash. Removing the block sort cut median CPU time for forest preparation from 733 to 559 ms on Low and 1,146 to 783 ms on Ultra in six local runs per setting. This measures forest preparation alone.
- Flowers, shrubs and turf fade with clearance. Plant generation evicts old squares individually. Distant loose stones share one draw, with matching shape and light at the end of the transition. The cliff cache builds ahead only in its spare time. The three-second rock forecast is capped at 320 m and resets on seeks. Keep the shorter forecast for ice and near detail.
- During two concurrent software renders the old loader timed out on two optional rock transfers. A controlled 32-second stall reproduced the problem. Fetch and read the body in the decompression worker so a busy renderer cannot fire the network timeout before consuming the response. Resolve URLs relative to the document, including on subpaths. Keep cancellation and the main thread fallback. Tested the built worker under the same stall and checked the returned buffers against two rock files and a glacier page. The same three files matched with networking disabled and the release service worker serving cached data.
- Ran `npm run check:cloudflare` with 527 tests and the Cloudflare dry run. `node tools/tree-distance.mjs` checks 2,048 unobstructed 10 m firs per distance on Low. At 2 km, the fraction contributing at least 10% of a pixel went from 36% to 56% in landscape and from 85% to 100% in portrait compared with the first #46 preview. Shader checks covered all four presets.
- On the Low phone start, `npm run memory` measured 308.3 MB opening and 253.0 MB open against limits of 380 and 330 MB after forced garbage collection. The Low phone route passed the original five budgets with zero detail failures, 422 MiB peak estimated texture and renderbuffer storage, 1,064,954 triangles on the Storegg ridge and 1,672,307 at Trailhead. See the [Storegg tests](playtest.md#check-the-storegg-glide) for the landscape approach, forced resolution changes and the 38 m pass over the western slope. Also checked the High valley view and Flower Basin. Check frame pacing, banking, small highlights on scree and petals, and battery saver on a real phone.
- Phase 1 covers the opening menu, timing marks, image decoding, grooming, terrain bounds, rock and ice memory and cliff pools. Light and cover retain exact samples with uniform 8 × 8 tiles on Low and Medium. Alpine and desert vegetation reserve instance data on the first visit. Seven compressed scenery files can load ahead of construction. Winter gear starts early on the snow routes. The raw world files are still the authoring source. Use `npm run memory -- --trace --routes --natural` to compare isolated starts. Only forced cleanup samples use the existing release limits.
- Phase 2 adds visibility checks for rock groups, grass, forests, lift spans, rooms and reflections. Low and Medium pack the tree and bough cutouts with color on the WebP path. Snow highlights fade with the needles. Both plant materials must supply LEVEL. Keep two shadow splits at 16 fragment slots. The next slot restores the far shadow and the one after that permits split slopes. Check optics-check.mjs and shoreline.mjs on High after graphics changes. F3 shows slow frames during play. GPU_AUDIT=1 in the play harness estimates texture and renderbuffer storage. The lighter bloom and 2× multisample experiments are confined to the harness.
- Phase 3 covers landing, park and camera queries, replay storage, tracks and crowds, audio reuse, touch and map updates. The corner map shares one readback and shows only the latest requested view. Find me works inside Blue Hall and pulling back clears open crevasses. Keep the 3D map awake while scenery can still advance. Saturated cliff pools must be allowed to sleep. Trick windows, descent and train contacts follow the 120 Hz simulation. Keep impact at 180 Hz. Muted or hidden pages suspend sound after the fade. The copied timing report retains first and latest full minutes for matching starts, gear and power settings. In a local Terrain Park check, DOM nodes and listeners stayed at 1,269 and 155 over 20 restarts.
- Phase 4 splits optional menus, versions survey assets individually, adds the Low and Full offline choices, and packs the distant slope separately where supported. Use VITE_KTX2=1 for an experimental Low texture build. WebP remains the default. Keep both old world revisions and previous hashed chunks across a Low to All graphics upgrade. A captive connection can trigger a one-time Low reload when a verified pack exists.
- Phase 5 streams 34 close rock shapes and 16 glacier pages. The collision survey and continuous coarse surfaces stay resident. Build both core files together and retain their matching hash. Keep the original world files in source control. The production build generates the pages. The worker can fall back to local decoding. Doorway requests take priority in the room worker, which falls back after an error or a three-second timeout.
- In Settings → Game, Battery saver caps presentation at 30 Hz. The normal target is 60 Hz. Show frame rate reveals a detailed report. Copy report keeps a first interval and five recent ones. It leaves selectable text if the clipboard is unavailable. Interrupted resolution probes roll back on restart, pause and settings changes. On slow connections a close view can briefly show the coarser shape.
- [Benchmarks, open checks and all 112 outcomes](performance.md) document the five phases. Validation for #45 included 521 passing tests, the Cloudflare dry run, `npm run perf:check`, both offline packs, failed download recovery, movement at the summit and in Superpipe offline, the HUD editor, atlas, diorama, restart and battery checks, and the Storegg crash through replay. The phone-sized Low route and its portrait 2× repeat include Storegg, Terrain Park, Raven Glades, Blue Hall and Trailhead. High was checked at Flower Basin, Mirror Lake and Terrain Park. Run heavy browser checks separately. One concurrent High run crashed. The isolated route passed after fixing the meadow shadow program. Estimated textures and renderbuffers peaked at 422 MiB on the Low route and 1,004 MiB on the High route. The Low and full downloads are 51.46 and 73.58 MB.
- For consistent captured comparisons, wait for `fallLineTest.settle()`, wait for `fallLineTest.mapReady()` and call `fallLineTest.refreshHud()` before the still. Do not block live play on those promises. Keep the performance budgets separate from hardware measurements. Low can still shimmer on distant needles. Check iPhone Safari and the RTX 4080 laptop for frame pacing and heat.
- Impact precomputation only runs near likely contact and validates the predicted coordinates. Conservative checks compare exact heights on uncertain terrain.
- The installer at `/?download=1` runs without WebGL. Test in a real build with `npm run build` and `node tools/offline-check.mjs`.
- In the live game, the return arrow calls the same restart as R. Hold Grind and drag on touch, G and arrows on keyboard, or X and the right stick on a controller. Resolve riding mode before sampling grind input. The extended park, banked link to the cliff, assisted pipe, varied skier traffic, patrol, buried firs, stick pressure and corks are integrated. Keep the joystick reference box fixed during a drag. The Trails and BASE maps use the survey. Diorama temporarily uses the same camera and terrain as the game. Close it and release its render targets before resuming. Playtest with tools/freestyle.mjs, contest.mjs, arena.mjs, atlas.mjs and visitors.mjs. See #39 for test status.
- Two three-start Low checks measured 306.1 and 317.2 MB loading Storegg, then 253.7 MB open in both, down from 361 and 314 MB on #44. The release limits of 380 and 330 MB use forced collection. With normal cleanup Ski Lodge peaked at 434.3 and 428.1 MB. The repeat still held 426.2 MB two seconds later. These figures exclude graphics memory. Test on Safari before drawing conclusions about phone limits.
- **Not yet confirmed by Cody:** he reported on 26 December that the picture froze on skis. The cause was found and fixed before the merge (see below), but he has not said yet that it works on his iPhone.

## What the game is now

One mountain, 10 by 15 km, that opens in a browser. Cody plays it on an iPhone in Safari, where it runs on **Low**, upright and on its side. Judge every change there first.

| Side | What is there |
| --- | --- |
| Fjord side (north) | Cliffs, forest, a village with houses to walk into, a gondola |
| Red Rim (east) | Canyons, arches and cactus country |
| North Icefall (west) | Glacier, ice tunnels, the ski resort with two chairlifts, a terrain park and a lodge |
| Fourteeners (south) | High Rockies: rivers, aspens, flower meadows, trails, a steam train, balloons |

The home screen now starts with an activity. There are 28 free flight launches, 5 snow starts and 23 walking starts. Checkpoints and time trials share eight courses. The landing challenge has eight starts. The three upcoming sports are labels only.

## Latest changes

### Powder turns, rails, jump timing and directional tricks

- In The Bowl, Cody's manual turns on the recording generally lasted 1.5–1.9 seconds per edge. The new auto-carve builds pressure, holds it and releases quickly. At 60 km/h in deep snow, the toe turn takes about 1.6 s, the heel turn about 1.8 s. The existing physics still drive the tracks, legs and chase view. Steering and cancellation keep the same controls.
- The rail hold rate is 4 radians per second with a 5 rad/s cap on pivots. Show the rotation of the feet, even when a flick puts the target well ahead. A diagonal slide should never score an extra press while the board is turning or another slide on release. Intentional changes still chain. The jump now charges fully in 1.1 s on snow. Taps, vertical flicks, walking and maximum power keep their existing behavior.
- Grab and Grind share a size-aware selector in `src/snowtouch.js`. A moving thumb can cross a straight direction for up to 125 ms on the way to a diagonal. Sample on the physics clock, preserve quick releases between ticks and light the selected dot only after the choice settles. Rebuilding the grab choice from the raw stick would interfere with independent spins.
- Regenerated the recorded mountain traffic with `node tools/riders.mjs`. See [playtest](playtest.md) for `bowl-turns`, `touch-tricks`, `rail-sweeps` and `grab-wings`. Check timing and deliberate grip changes on an iPhone, especially with custom button sizes.

### Snow controls and recovery from a missed pipe hit

- Pause on snow to choose one of the five runs, open any park line or change gear in place. Switching while paused should preserve position and speed. Back from the run list keeps the same session. The snow shortcuts also work while walking at a snow start and riding the chair.
- In chase view on skis or a board, double-tap the visible rider at 20 mph (about 32 km/h). The test uses the projected body, so orbit and zoom can move the target. Steer sideways through linked turns. Jump, push up afresh or double-tap again to cancel. Keep the assist in the snow edge calculation so it cannot wind up a trick. Rails, airtime, low speed and the pipe release it.
- Straight down tolerates about 20° of thumb drift through takeoff and the flip. Deliberate diagonals still cork. Test a grab and the stick circle separately. Rebuilt background traffic with `node tools/riders.mjs`.
- The recording showed a switch landing followed by repeated short climbs of the same wall. In the Superpipe, only the dedicated assisted start may hold a target wall. A short climb should roll back under gravity. Brake or countersteer after the drop to release assistance. Releasing Jump below the lip should still pop if the rider lacks speed for a lip air.
- Reproduce with `npm run play -- --site 54 --size portrait2x --script tools/snow-controls.mjs`. The last scene sets up a switch rider 80 m into the pipe, climbs the right wall and holds left across the floor. On a physical phone, check double-tap reach at different camera distances, steering while carving, and an off-line landing from Big Air.

### Superpipe entry, 180s, Method and the glades in #42

- Pick Superpipe (`/?site=31&line=pipe`). Coast to ride up the left shoulder or steer right early to mirror the approach. The rounded entrance carries the bases up and over the lip. The opposite wall still launches the rider. Brake to take control. Riders coming straight from Big Air keep the open centre.
- A clockwise or counterclockwise circle of the left stick on skis or board gives a 180° after takeoff, or a revert on snow. Z also works. Complete the circle with at least 0.17 s of air left. Clear both touch and physics gesture state on transitions so a landing cannot turn an unfinished circle into a revert.
- For Method, drag Grab diagonally up-left and hold through the apex on a snowboard. The free arm extends as the tail kicks up. On portrait screens the chase camera frames the hand above Grind. Preserve the side of the wall on screen when tuning the angle. Check both walls with `test/superpipe.test.js`. The scarf has blue fabric and black stripes in both meshes. UI highlights are light blue. Course markings, medals and warnings keep their meanings.
- Reset takes the top centre on the first impact frame, outside custom HUD positions. Use the same restart as the return arrow. Restore the saved layout when play resumes.
- Fir now drops 305 m, Raven 363 m. Raven starts 5 m farther east to clear Viking. Grade the survey before planting and keep both groomed exits fixed. Both High menu photos were recaptured. Run `node tools/riders.mjs` after changing the pipe. Its old recorded line went through the new snow.
- Run `npm run play -- --site 31 --size portrait2x --script tools/bluebird.mjs` for the climb, adjacent drop and Method frames, both directions of spin, landing switch and first-frame Reset. Also ran `tools/glades.mjs`, the HUD, startup and panel layout checks, and `npm run check:cloudflare` (403 tests and the dry run). Low memory in Chromium was 360 MB opening and 313 MB open. Touch timing, sound and frame rate on a physical iPhone still need a device pass.

### Per-activity HUD layouts, startup and mountain logo

- From the main menu or Pause, choose **Settings → Game → Customize HUD**. Tap a control or use the selector, drag the control, then set its size (60–165%) and opacity (15–100%). The grip moves the panel and the minus folds it. Arrow keys nudge a focused control by one pixel, or ten with Shift.
- Wingsuit, On foot, Snowboarding and Skiing have separate layouts. Save commits all edited activities to `fall-line.hud.v1` in this browser on this origin. Cancel and Escape discard the session. Reset and Undo apply to the selected activity only. Preview saves are separate from production saves.
- Keep the simulation in Settings while editing. The preview uses copies of the real controls without gameplay handlers. Positions are viewport-relative centres, clamped to the safe area after scaling. Untouched buttons keep the default responsive positions. Moving the map moves its size toggle too. The gear switch follows map size changes unless it has its own saved position. If a player is steering through takeoff, keep the held stick under the same thumb until release.
- Progress comes from completed survey and texture loads, world assembly, and the first render. Percentages represent weighted stages of the build. Keep recovery and offline management outside the game progress display. The twin peaks identify the game. The wing symbol still identifies Dive and BASE.
- Local build `6898a6f0ac6d` passed 397 tests and the Cloudflare dry run. The mobile browser checks included all 40 control and activity combinations, saved settings after reload, layout changes while steering, and a moved gear switch at each map size.
- Check with `node tools/startup-layout.mjs`, `node tools/hud-layout.mjs`, `node tools/panel-layout.mjs` and `npm run play -- --size portrait2x --site 0 --script tools/hud-editor.mjs`. Repeat with `--site 31` for both kinds of snow gear. Test on an iPhone with Safari's bars changing, especially two-thumb steering, opening the map, switching sports and relaunching from the Home Screen.

### Phone controls in #40

- The attached Safari references show a game area of 430 × 725 CSS pixels. From the top, the right stack centres are Deploy (359, 288), Right tilt (359, 416), Left tilt (359, 494) and Stunt (359, 593). The gap above the tilt pair is deliberate. Opening the canopy leaves that slot empty. The optional left tilt layout still works.
- On foot, Dive replaces Roll at (365, 454), with Jump at (365, 566). They have equal diameters. Q and controller B still roll on foot. On snow all three actions have the same diameter and keep the Powder Keg centres from #39. Walk and Strap in stay below Jump.
- Quick tips appear during startup. Speed and brake gestures still work without labels on the stick. Keep the urgent parachute warning, grip and stunt feedback, and the eye response separate from automatic coaching. The course arrow moves above the pilot at the cliff when the first ring is below the camera. Leave visible rings aligned with their targets.
- The identity line and inline measurements leave room for the timer. On narrow screens the units sit below the figures. The latest HUD test covers 66 combinations of screen size and safe areas, seven layouts and three map states, including large altitude and score values.
- Tested local build `691ef543ed13` with 390 passing tests and a successful Cloudflare dry run. Also checked the pause and result panels at 12 sizes, tips at seven sizes, and another 117 phone layouts. Played a timed Ridge line run through landing, switched to the park, checked consecutive frames on snow and in flight, and used Walk and Strap in at Powder Keg. The two-thumb test holds both tilt positions in the suit and under canopy. Holding Stunt and steering at the old Deploy position started a barrel roll and left the parachute closed. At Big Air a swipe across Wings kept the active grab on both skis and board. A separate tap triggered flight. Keep the heading width independent of trick name length so Terrain Park stays visible during Mute and Melon.
- On a real iPhone, check reach with Safari bars open and closed, change orientation while standing still and try a grab while steering. Confirm frame rate and readability on the device.

### Mobile flight controls and run menus in #39

- With Safari bars open at 430 × 725, the marked Powder Keg centres for Grind, Grab and Jump are near (365, 372), (365, 489) and (365, 605) in CSS pixels. Account for the larger Jump radius when spacing the centres. Keep Walk, Strap in and Skis on directly underneath, even in landscape. Jump stays put as the rider brakes. Lift and door prompts still use a separate space.
- The top-left readouts now end at y=116 on snow at that size. Deploy still leaves 105 pixels below it in flight. Keep the timer underneath the measurements and maintain the optional left tilt setting.
- The corner map starts at 84 × 64. The hide, restore and minimize controls cycle through Small, Hidden, Full and back to Small. Older builds wrote `1` even on untouched installs, so these reset to Small once. Old hidden maps stay hidden. Save an explicit choice by name only after interaction.
- Takeoff requests a wider sheet of contour data before the camera zooms out. Avoid drawing a partial sheet while waiting for the GPU. Scale building markers down during flight so the arrow and the next ring stay clear.
- Use the launch image behind the Pause and results headers. Resolve the image URL against the document because the built stylesheet lives in a subdirectory. Keep the landing flag separate from the numbered rings. If the scorecard needs scrolling, keep the actions accessible. The Pause subtitle uses the current ski run.
- Mute is left and Melon right on skis and snowboard. Ski Melon reaches behind the right heel. Show the actual airborne grip in the status and the requested direction on the thumb control. A swipe can precede the change of grip. In the touch test, wait for the pointer move before stepping the physics.
- All 390 tests, the Cloudflare build and Wrangler dry run passed. Checked 1,176 HUD combinations at 56 screen and safe area sizes, including lift prompts, both tilt layouts and the binding switch. Checked the map across reloads. Played Powder Keg on both types of gear, walked and strapped back in. Flew Ridge line to the results and switched to the terrain park. Reviewed consecutive frames at 2×. Re-run the phone scripts in docs/playtest.md when changing the controls. Physical Safari reach, sustained frame rate and sound still need a device check.
- The earlier #39 review also checked 12 panel sizes, Big Air grabs on both sets of gear, holding each tilt while steering in flight and under canopy, and rear view in landscape. Its Cloudflare preview contains the earlier HUD positions.

### Clearer controls and race results on `codex/launch-guide` (#38)

- From the bottom up, flight uses Deploy, Stunt, Left tilt and Right tilt. Keep that first slot empty when the parachute opens so the same finger cannot hit Stunt. Keep the optional left tilt layout above the joystick or alongside it in landscape. Snow uses the same anchor and equal gaps for Jump, Grab and Grind. At 430 × 725 the gap is 36 CSS pixels. Test the full joystick reach and the look-back hint together.
- Swipe Grab left for Mute and right for Melon on the board. Follow the same mapping for the keyboard and pad. Keep the hand on the correct board edge. See #39 for the matching ski directions. Never treat a flick through Grab as a second press.
- The toolbar is Restart, hold to look back and Pause. Tap the corner map itself to open it. Change the current view or toggle audio in Pause. The default camera is under Settings → Game. The title speaker and the C, U and M shortcuts still work. The timer sits with the ring count. Count gates separately from the landing target and show one running clock.
- Pause groups actions under Current run, Mountain and Options. Preserve the Park lines and Controls submenus. Keep the scorecard actions available while scrolling. The More button depends on the height of the details pane and disappears at the bottom or after rotating to a larger viewport.
- All 388 tests, the build and the Cloudflare dry run passed. Checked 255 layout combinations, six menu sizes, the Ridge line time trial, The Bowl grab sequence, walking, both tilt settings and canopy controls. Keep the physical iPhone check for reach, Safari bar changes, audio and frame pacing. See #38 for preview and playthrough notes.

### Launch menus and touch controls on `codex/launch-guide` (#38)

- Start with a sport. Wingsuit modes lead to an objective above four map choices, then to a launch or course and its preview. Keep the rules in sync with `LATE` and the target rings. Back restores the previous choice, including keyboard focus and the launch list position. The map and Diorama should follow that selection. Clear the trail on a fresh home visit, preserve it on a quiet preview.
- Use **Settings → World** from setup or pause for the time, snow, skis or board and No falls. **Pause → Park lines** lists alternate starts with descriptions. The play helper is `g.parkLine(key)`. Keep hidden controls out of keyboard and controller navigation.
- **−** shrinks the corner map. The crossed-out eye hides it, and the map with **+** restores it. Use pointer release inside the button for a second thumb while steering. A short tap on the eye arrow beside Pause explains the hold. Release, cancellation and loss of capture must end the look without turning the pilot. Keep lift markers clear of the cue.
- All 386 tests, the production build and Cloudflare dry run passed. Inspected phone-sized map interactions, rear view on foot and in flight, landscape snowboarding and helmet views. Checked menu layouts from 320 px wide to desktop. See #38 for the extended activity playthrough and preview. Check reach, frame pacing, audio and controller feel on real hardware. The manifest changes seven files (3.84 MB uncompressed), with no new terrain or audio.

### Activity home and controls on `codex/activity-home`

- Launching at the root opens the activity menu. `?site=31&line=pipe` still opens the park ready screen. Preserve `#enter` on both screens for quick start, and the six lane buttons for deep links. Scope shared selectors such as `[data-gear]` and `[data-area]` to the active menu. The real pilot stands at the selected start on the ready screen.
- Tap for a hop or hold and release to jump higher. The walk charge starts after 100 ms and reaches full strength at 600 ms. Keep the snow load and the sprint flick separate. Round Jump, Grab and Grind need equal edge gaps. Hold the eye arrow, L or L3 to glance back. Never write the glance into steering or the saved free look.
- Open Map or Diorama from setup or Places. Closing either restores that step. The corner map remembers full, small or hidden. The full map restores its controls when reopened. `MapTaps` waits for a potential third tap before committing zoom. Cancel the pending gesture on a drag, pinch, layer change or close.
- The first 384 tests, production build and Cloudflare dry run passed. A landscape playthrough then caught a dropped jump on the Superpipe approach. The new regression failed before the fix and all six Superpipe tests passed afterward. Keep the ordinary leg extension on the approach. Once on a wall, pump into the transition as before. Checked activity and Places screens, the jump and tilt script, rear camera and helmet, and map layers including zoom while controls are hidden. The #35 offline test fetched seven changed files (3.83 MB uncompressed) without downloading terrain or audio again. Use the commands in `docs/playtest.md`. Run software WebGL sessions sequentially to avoid memory pressure and slow tap delivery. Physical iPhone frame pacing, comfort and hardware controller feel remain unverified.

### Sound previews and tilt placement on `codex/sound-preview-tilt`

- Moving any of the 18 sound sliders previews it through the master. The light blue speaker identifies the active sound. Keep previews outside the scene gain and underwater filter so nothing else wakes up during pause. Cancel on mute, screen changes and page hide. A late recording must never play after switching channels. Check short effects after a slow drag too.
- The touch switch in Settings → Game moves both tilt buttons. The default is right. `fall-line.tiltSide` also applies under canopy. A wingsuit tilt must be released during deployment. The smaller joystick reaches full input at 43% of pad width and the knob tracks the finger out to 50%. Keep the measurement centered on the fixed pad.
- All 370 tests and the Cloudflare dry run passed. The #34 offline copy updated six files without fetching new terrain or audio. Phone-sized Storegg checks cover the title and pause previews, both layouts, simultaneous steering and tilting, and deployment. Use `tools/sound-preview.mjs` and `tools/thumbs.mjs`. See #35 for final results. Confirm loudness, reach and frame rate on a physical iPhone.

### Volume sliders and Diorama on `codex/volume-and-map`

- Settings → Sound has 18 independent sliders plus the master. Each speaker restores the last positive volume. Keep the original `mix` switches in `fall-line.audio` and store levels separately so a muted channel survives upgrades. A vertical swipe starting on a track can send an input before the browser starts scrolling. Only commit a tap or a horizontal drag.
- Drag to pan. Move two fingers sideways to rotate and vertically to tilt. Pinch and twist still work. Combine both touches in one camera update and flush on release. A mouse uses the right button or Shift to orbit. Keep tap-to-focus separate from lifting a finger after a pinch.
- All 367 tests and the Cloudflare dry run passed. Phone-sized Terrain park checks covered the title and pause mixers, audio gain, mute, reload, rotation, Find me, a full two-finger sequence, tap focus and resuming the run. See `tools/sound-controls.mjs` and `tools/diorama-touch.mjs`. Check scrolling across the sliders, two-finger precision and sound on a physical iPhone in Safari.

### Mountain sound on `codex/mountain-audio`

- #33 builds on #32 (`018fc89`). The last production baseline before this release was #31 (`1c0846d`). The earlier mixer-only commit on #33 is missing the sound assets, controls and gameplay integration. Use the complete release for testing.
- Tap Sound for the original title score, or toggle sound in Pause or with U during a run. Settings → Sound remembers 18 channels and volume. The title has a separate gesture unlock state. Keep the sound buttons out of the general unlock handler or the first tap may immediately mute again. The speaker moved into Pause in #38.
- See [mountain sound](audio.md) for the mix, moving water, wake and contact sounds, bird habitat, landing surfaces, doors, hearth and train. Include all 11 local MP3 files in offline builds. The sound check in `tools/offline-check.mjs` meters the output after an offline restart. Preserve teardown on mute, pause and page hide.
- All 359 tests and the Cloudflare dry run passed. Phone-sized runs covered Settings and the Terrain park, grass to shallow water at Blue Fork, doors and the fireplace at Ski lodge, rail sounds at Old mill and Storegg flight through canopy opening. The Low startup check measured 356 MB opening and 313 MB open in Chromium. This check does not include later native audio buffers.
- An installed copy of #31 automatically fetched 18 changed files (5,083,441 bytes) in a local upgrade test. The full offline catalog is 78,406,756 bytes, including 1,115,188 bytes of audio. All 161 files matched on a cold offline restart. The separate game test verified offline title output, mute, Superpipe and the Home Screen launch. Check iPhone audio focus, quality, memory and frame rate on the real device. A short landscape can show a lift marker over a jump hint.

### Free rotation and saved controls on `codex/free-rotation`

- Grind, Grab and Jump share one vertical layout on snow. The left stick sends rail sweeps even when the other thumb is holding a grind. A centered Grind no longer copies the steering direction.
- A held flip or spin has no landing target until release. The available time and angular acceleration limit recovery. `tools/hold-turn.mjs` checks the last part of Big Air and two independent touches on a box and a rail. The recorded visitors were rebuilt with the new physics. The early in-run hints explain how to turn during a grind and when to release in the air.
- Saved copies on #30 can still open the previous controls when online. Vite now builds `src/sw.js` at the same worker URL with each catalog version. For an existing complete copy the worker can refresh up to 8 MiB of changed files on launch. It requires Web Locks and skips paused downloads, known cellular connections and data saver. An unknown connection can use mobile data.
- An older open window may have to close and reopen once. Newer windows offer Reload on the title screen after a refresh. Keep the previous hashed chunks available for a run already underway. Recheck an actual iPhone Home Screen install separately from Safari and the preview. See [playtests](playtest.md) for offline restart and rotation checks.

### Pull request 31, touch controls on `codex/controls`

- The smaller stick uses the same 43% radius for the white knob and the input. Keep its center fixed during each drag. Pull Jump down to sprint on foot or preload on snow. Flick up to jump. Release a sprint to stop.
- On skis and snowboard, the right column is Grind, Grab, Jump from top to bottom. Keep the three centers aligned when Wings or Ride appears. On short screens the minimap sits to the left of the column with the gear switch underneath. Checked the snow controls at 31 viewport and safe area combinations. The flick test ends the upward swipe over Grab to check that it only jumps.
- Both tilt buttons are on the right. They return after the canopy inflates. The harness lean is limited to about 26 degrees and leaves steering and flare independent. Clear a held tilt when deploying.
- Test with `npm run play -- --script tools/thumbs.mjs --size phone --site 0`. Both portrait and landscape passed the flight and canopy checks. Also ran flick, freestyle and grab-wings for board and ski gestures. The layout check covered 17 viewport and safe area combinations. In the stick-release test, wait for the actual touchcancel event before fast-forwarding the clock. Check the latest preview result in #31. Physical iPhone testing remains open.

### Offline play

- The Vite plugin writes the Home Screen icons and hashes all distributable game files after bundling. Keep sw.js and offline.json out of that list. The service worker uses the root for index.html so Cloudflare will not redirect it. The URL still picks the line and picture quality.
- The download screen saves verified files and can resume a partial copy. Only the last complete version is active. Keep the existing saved copy if an update fails. Download from the same browser or installed Home Screen icon used on the plane. Preview and production use separate storage.
- The phone download script is `npm run play -- --site 31 --size phone --script tools/downloads.mjs`. The current pack is 77.3 MB. Keep the download panel scrollable on short phones. On iOS, add the icon before downloading and open it to start the download.
- Chromium detected a corrupt terrain file, resumed, repaired a missing file, interrupted an update and restarted with the network off and HTTP caching disabled. It checked all 150 files, opened Places and started moving in the Superpipe. WebKitGTK also rode offline after a restart. All 337 tests and the Cloudflare dry run passed. Low memory measured 377 MB opening and 312 MB open. Check the Home Screen workflow on a physical iPhone before relying on it for a trip.

### Pull request 29, freestyle and the resort map

- The main park now runs 1,720 m. The banked trail reaches the 11.6 m cliff takeoff at 2,814 m. Keep the snow surface, skier routes, forest openings, chalet sites and map on the same survey. The regenerated traffic has 31 lines and 59 riders. On regular trails riders look 1.6 seconds down their recorded routes, check speed or wait when the player is ahead and ease back into motion. Late crossings still transfer momentum. The audience uses the same joint shader as the riders. Place them on the deck behind the padded panels and inside the drop at 11.8 m. Keep the separate audience draw call batched.
- Stick travel sets both rotation rates, and the angle controls how far the shoulders drop off axis. In the pipe, a 22° flick either side of forward turned and inverted. Centering gave the rider time to spot the next wall. On short hops, the remaining airtime limits the trick. A fresh lean after takeoff can change a tuck into a flip. Keep the grab hand separate.
- Keep the steering dead zone radial. Check a held 30% input 22° off forward on both walls and compare to the same flick at full reach. A twisting flip and a tilted spin share angular speed through the diagonal. A slower flip needs more airtime, so repeat full-height wall tests from the top instead of on the shortened last wall. The simulated touch checks in tools/freestyle.mjs landed both light corks and all three grinds.
- On Low, glacier fields only keep occupied blocks. The graphics card holds the surface openings after upload. The winter scene checks the two tunnel views.
- An independent review caught a hidden landing, stiff straight airs, hard-to-read board edges, high chalet foundations and crowd repetition. The second pass revised the chase camera, leg and arm poses, graphics, patrol gear, shadows, course edges, spectators, finish and map labels. Five resort start pictures have been retaken.
- Size the touch pad before the first play frame. On narrow phones its center moves when the snow controls first appear. Keep that center fixed for each gesture. Cancel an uncommitted jump when opening a menu or losing focus. Leave the committed launch alone.
- Keep shortcuts out of the search field, center the selected gate, show the pilot in the model even in helmet view, and ignore empty sky when picking an orbit point. Check pinch, Find me, reopening a checkpoint flight and returning to the last custom start. See the [playtests](playtest.md) and [motion references](references.md#snowpark-motion).
- A second independent frame review caught the legs coming through the audience jackets, ski poles overlapping in profile, redundant hints and presses hidden by the chase angle. Check the cuffs, hems, phones and gestures with tools/spectators.mjs. The two-stage camera offset only builds for a nose or tail press. Do not steer it after the board through a rail sweep. Check both rails and the desktop controller scene in tools/edges.mjs. The phone, winter, visitor and desktop gamepad checks passed, as did all 335 automated tests and the release dry run.
- A custom on-foot start could point directly at a tree three metres away. Keep the selected ground point and prefer the nearest open view within 75° of downhill. Check ground elevation ahead and allow the sparse edges of the crown into the picture. The phone map test now frames the mountain between the fir and the rock face. This check only sets the initial heading. Leave crown contact and trunk collision separate. Air drops use the original downhill heading.
- The map and high-detail course captures passed separately after concurrent browser runs crashed on the test machine. Run them one at a time. See the pull request for preview verification.
- Check touch feel, physical controller response, audio and frame rate on real hardware. Review the preview before merging.

### Pull request 28, stick release, off-piste riding, trees and balloon impacts

- Losing a pointer capture notification could leave the stick latched forward. End it on the steering finger's release or cancellation, with a fallback for interrupted touches. Preserve the other thumb and the rail sweep. Move the knob and keep the speed label fixed.
- The old vertical boundaries at x = −3540 and −2800 switched board height models and removed the snow correction. Continue the smooth board surface across both shoulders, keep glacier openings and use the same relief in the cliff mesh and collision. Two false falls are reproducible on the old build. Cody's precise line is unknown.
- In a flat groomer test both sets of gear coasted from 54 to 31.8 km/h in 10 s, previously 15.8 km/h. The change fades out on steeper slopes. Keep braking, rail spacing and Big Air timing covered.
- Tree collisions use tapered trunks. The nearby branch cards use the same folded bough geometry to find a brush, flex and spring back. Rustles vary in level, pitch, duration and stereo position. Walking probes and camera checks should never trigger them.
- A high balloon hit used to run out of local ground and freeze after 4.8 seconds. Check the pilot's path against the moving mesh before recording the frame. The cloth takes about 0.2 s to compress and release. A basket hit rocks the suspended assembly. Keep the door open for launch. Ground patches now follow long falls, and the timer alone cannot end one. The camera and replay must follow through to land or water.
- The pool below the balloon can be several metres above the riverbed. For these falls keep the river position buffer for buoyancy and camera clearance. The replay lifts over steep banks to avoid clipping the helmet. A later splash must leave the initial balloon sound intact, and distance to the burner follows the falling pilot.
- See [playtests](playtest.md#stick-branches-and-balloon-contact) for the four new scenes. Check the feel, stereo balance and performance on an actual phone. Long ragdoll falls can take over 20 seconds. Try again still skips the fall.

### Pull request 27, Terrain park, spins, reverts and glades

- On long powder runs, the live end of a track could join back to the oldest point after about 150 m on Low. Keep the draw range in order when the track wraps. The groove stays on the surface. `src/snow-spray.js` throws grains and loose powder from the trailing edge, weighted towards the outside of a turn. Pass each physics step its own time and keep updating airborne snow beyond the chairlifts. Run `tools/powder.mjs` at the Bowl to see the same carve with the two effects isolated. Use `tools/glades.mjs` for longer runs.
- On a rail, `railSweep` accumulates the signed change in left stick angle. It accepts uneven arcs in either direction and settles to the nearest quarter turn on release. Keep touch samples between physics ticks and let a new gesture pick its direction before committing to a slide or press. On open snow a circle still does a revert. Use `tools/rail-sweeps.mjs` on site 31 for two opposite touch spins and `tools/trickline.mjs` for jump exits and reverts.
- On jumps over 14 m above the snow, Wings used to cover Grab and steal the next touch. Keep Grab fixed while riding. The separate Wings button sits above it in portrait and left of Jump on short landscape screens. In a 320 × 480 viewport with large safe areas, leave room below the minimap and hide the redundant Wings tip over the map icon. Run `tools/grab-wings.mjs` on site 31 in both phone orientations after touch layout changes. It checks re-grabs, swipes across Wings and a deliberate transition to flight.
- While Wings is available on skis or a board, the height readout uses the same distance above the shaped snow as the button. Elevation above sea level made a Big Air grab look like a 1,288 m drop. The touch test now holds and releases Jump on screen, checks the height during the trick and checks that the descent counter returns on landing.
- Cody's second playtest raised missed post-jump spins, excess exit speed and crowded rails. There are now four starts on the park card and in Pause. Reuse the offsets in `src/park.js` when launching a run. A restart or gear change should keep the line.
- In three lanes of six, the 18 features span 35–58 m horizontally. Coasting straight through the center take about 3.5–3.8 seconds between mounts, with exits around 46–51 km/h. Steel friction increases progressively on the course. The groomed gaps scrub speed and still let the rider cross a lane. A sustained brake cancels the entry assist. Keep this behavior local to the park.
- The five-jump line finishes on two XL kickers. Big Air uses a separate fast approach and cushioned landing, then feeds the Superpipe. Aligned early releases on a rising kicker get up to 0.4 s to clear the lip. Keep queued turns through that extension. Keyboard and touch presses can both start and end between frames. Apply one analog response curve and keep grab selection on the other hand. An intentional first spin with at least 0.36 s left uses short-hop limits when needed. Reversing a wind-up before launch differs from checking the rotation in the air.
- The pipe is 220 m long. `src/superpipe.js` integrates across the curved wall and down the fall line separately. The wall transition carries momentum into the air and reserves return room near the exit. `src/kit.js` projects the bases onto the wall and `src/snowview.js` eases outboard to show the inside rim. Check both sides. The sky should give way to the landing by the apex of Big Air.
- The park start reserves the selected event for the run. Background riders on the same line could block the camera during an airborne trick. Riders still use adjacent events and other resort runs. Keep the course tags in the generated riders table. Check the backflip with the `snowboard` play scene, which now asserts actual inversion over L and a scored landing.
- Rebuilt 31 riding lines and the park menu photo. The [playtest guide](playtest.md#snow-contact-and-tricks) includes `quickspin`, `venue`, `parkplay`, `trickline` and `flick`. All five passed in phone-sized Chromium. See the PR for the full test count, Wrangler dry run and preview verification. Actual device timing, performance and feel still need hardware checks.


- Circle the left stick either way on snow, or press Z. A revert changes which end leads and skids a little speed away. Hold the approach heading through the pivot, especially if he comes to a stop uphill. Touch samples arrive between frames. Keep both the pointer path and the controller path through `StickCircle`.
- A firm tap at takeoff commits a 180. Holding out near the rim for about three quarters of a second on a full jump gives a 360. The takeoff snapshot still protects a held carve on a natural lip. Carry quick taps through the leg extension. With almost no airtime left, a new nudge trims the landing. A swipe on Grab can change the grip independently.
- All three park rail lanes have long features. Tap sideways to set a slide, hold to keep turning, load and release Jump to trick out. `tools/trickline.mjs` links a spin on, a rail rotation and a grabbed exit, then reverts. Settling in a slide earns it separately. Braking between features cancels assistance. Rebake `tools/riders.mjs` after any more changes to the approach or snow physics.
- On snow the follow camera lifts over the uphill side before moving in. Use the actual elapsed physics ticks for the downhill travel and blend the landing allowance. Keep the wider walking probe for other modes. `tools/slopes.mjs` checks successive rendered frames. A wall or low roof may still require a tighter shot.
- Carry both kinds of gear from the pack, with bindings facing out and ski poles strapped alongside. Check the rear, side, walk and remount shots from `tools/carry.mjs`. Keep the shoulder hysteresis through 90° pivots.
- Fir and Raven are signed powder routes in the ski menu and map. `src/glades.js` defines both the line and the tree spacing. Apply spacing to the full planting order before quality filtering so a phone has the same gaps as a PC. Both runs return to a piste. Use `tools/glades.mjs` for an actual descent in each. See the [playtest steps](playtest.md#snow-contact-and-tricks).

### Pull request 26, Terrain park and snow controls

- Terrain park has separate Rails and Jumps starts. Switch lines in Pause as well. Eleven features line up with the center start, with a more technical lane on the left. The right lane has S, M, L, XL and M jumps with longer shaped landings. Ride straight, tap sideways to slide, center and tap again to pivot. Use forward or back for a press and Jump to pop off. A committed turn cancels approach help.
- Tap to push with the back foot on the heel side. On mobile, pull Jump down and flick up. A diagonal flick winds up a spin. Steering up the ramp does not initiate a flip, even with Grab held. Swiping Grab chooses the hand position independently. A released spin aims for a reachable half turn until the rider steers again. See [controls](snowboard.md).
- `src/kit.js` solves each running surface separately. The boots take the full correction and a two-stage filter lets the knees absorb it. Impact timing drives an additional compression. Keep this visual correction out of the physics and the camera. Read-only draws at one game time must leave the pose unchanged.
- `src/groom.js` builds the shared groom boundary. The snow shader reads it from the paths texture. The wintry outer layers keep the existing rig, with procedural wind folds and a fixed-step scarf simulation using collision proxies. New menu pictures cover the five resort starts. Rebuilt all 59 riders.
- Compare the same run on both sets of gear. Repeat the [phone flick and park scripts](playtest.md#snow-contact-and-tricks) after input changes. Use `--site 31` with parkplay to include the home buttons. A full reload in software WebGL took 36 seconds here, so the browser allows up to 180 seconds for navigation. Movement checks still use the original deadlines. Test holding forward and Grab before a lip as well as selecting Grab in flight. Watch the boots on a Melon and the transition out of a press on short rails.

### Pull request 25, Turns on snow

- Ski and snowboard edges build pressure, unload and set again through a linked turn. Each ski follows the slope independently. Boots stay in the bindings and knees absorb changes in height. The deck and ski tips flex over the actual rendered ground and park triangles. Rails have separate support.
- The follow camera moves between shoulders, carries the slope angle over a lip and looks down the run during a spin. Turn the stick across the slope on landing to feel the difference between a clean line and a skid.
- See [the controls](snowboard.md) for spins and grabs. Since #27, holding Grab alone leaves the steering stick available for rotation. Drag the Grab button separately, or use Shift with arrows, or LB with the right stick, to keep steering a spin. Let the stick return to centre early to spot a landing. A two-handed grab no longer loads a jump on touchdown.
- More varied packed and loose snow, spray from the loaded edge, paired ski tracks, a softer start to tracks after landing, more light on the jacket and winter trees. New poses and contact for riders nearby. Rebuilt the 31 recorded lines for 59 riders and six menu pictures.
- Inspected the phone, landscape, keyboard and simulated gamepad sequences. After another review moved the camera back a little, adjusted heel turns, arm reach and poles and moved a hint away from the rider. The phone `snowboard`, `resort` and `live` scenes passed, including the table, rail, actual tree impact and recovery. The old forest route came to a stop before a collision, so the test now aims at a specific trunk.

### Pull request 23, Snow days

- **Snow gear.** He changes out of the wingsuit into a cobalt jacket, black pants, helmet and goggles. `src/pilot.js` (`winterize`, `dress`), `src/outfit.js` (`snowsuit`), modelled in `tools/pilot/snow.h`.
- **Skis as well as the board**, with poles. `src/board.js` is the physics, `src/stance.js` the body, `src/kit.js` the gear, tracks and spray.
- **Riding.** A tap on Jump is a hop, held for a second it is about 2.7 m. Stick down turns board or skis across and stops him. A tap on the picture pushes off. Eight grabs by the direction of the stick, different ones for skis and board.
- **Time of day.** Morning, day, golden hour, dusk, night, and a day that passes into night. `src/daylight.js`.
- **Snow conditions, no falls, camera.** In #38, snow and No falls moved to **Settings → World**. Camera remains under **Settings → Game**.
- **Maps.** A small one in the corner and a big one in 3D with search, lengths and slopes. `src/map.js`, `src/runs.js`, `src/chart.css`.
- **The wide valley** past the trailhead has fields, a river, hedges and ranches. `src/valley.js`.
- Aspens have light and shade up close, and far flowers stand up in patches. `src/forest.js`, `src/ground.js`.

**The freeze.** On skis or the board the picture stood still while he moved on underneath. In `loop()` in `src/main.js` a local variable called `air` hid the import of the same name, so every frame failed before it was drawn. The scenes of `npm run play` step the clock by hand and never ran that code. The `live` scene now rides on skis and on the board with the real clock.

### Pull request 22, Fuller Fourteeners

Full rivers with steps and white water, new rock, more trees and flowers, balloons, rafts, a steam train and a mill. Tilt buttons in the air. New title screen, places and pause menu.

## What is left

Ideas and known weak spots, in no fixed order. Ask Cody what he wants first.

- **On devices**, check sustained speed on High on Cody's laptop, iPhone Safari portrait and landscape, and a real controller. Compare the follow view through quick edge changes and the release timing on a 180. Confirm the original ski freeze stays gone. Software rendering checks the frames and simulation but gives no useful device frame rate.
- Check switch landings at awkward angles near rail ends and irregular lips. The contact tests cover both sets of gear, grabs, jumps and the halfpipe, but cannot exhaust every approach. Low uses simpler distant trees. Inspect those and the shape of powder in low sunlight on a moving phone.
- Rock faces above the ski runs repeat when seen from close by.
- There are no goals or challenges on the snow, such as a score to reach. The game he sent as a reference has them.
- At night he is a dark figure, even near lamps.
- Replays cover flights only, not riding.
- In thick forest, branches can hide him for a moment after a fall.
- Later, in Cody's words: sections of the mountain that are unlocked over time, and more kinds of terrain on the same mountain.

## Traps

Each of these has cost somebody an hour.

- **The normal loop and the test clock are two paths.** After changing `loop()`, `curtain()` or anything that reads `held`, run `npm run play -- live` as well. Sound, gamepad, replay and the map are only driven by the normal loop.
- **`air` in `src/main.js` is the light and the weather**, imported from `src/air.js`. Do not call anything else that.
- **Shaders are template strings.** A backtick in a shader comment ends the string and the game does not open.
- **A new uniform in `src/air.js`** has to be declared in `airOnMaterials()` too, and has to survive the text replacements in `shade()` in `src/cascades.js`.
- **After changing `src/board.js`, or land or park in the resort**, run `node tools/riders.mjs`. The other skiers follow lines recorded with the same physics.
- **On Low the ground is drawn from corners 3.3 m apart**, a hand higher or lower than `world.height`. Anything that lies on the snow uses `ground.drawn(x, z)`.
- **In the park** use the higher of `ground.drawn` and `park.drawn` for visual contact. Leave `Ride.ground` on the smooth surface. Changing one without the other can bury a tail or shake the camera. Run `test/gear.test.js` and `test/ground-drawn.test.js` after changes.
- **Spin and grab** use separate touch pointers. Keep the held steering snapshot at takeoff. Otherwise grabbing over the lip can turn a tuck into an unwanted flip. Use the swipe angle and preload for flicks so event batching cannot change the trick. Keyboard and controller still have a shared-stick option. Keep the arrow and right-stick latches through modifier release to prevent late flips or camera swings.
- **Backwards.** `b.edge` is his left and right as he travels, `b.lean` is that of the board. They differ in sign when he rides switch.
- **Write file names out in full** in `src/outfit.js` and `src/assets.js`. `tools/check-cloudflare.mjs` reads them from there to see that nothing is missing.
- **New starts go at the end of the list** in `src/world.js`. Links and saved distances count on the order.
- **Memory.** An iPhone closes the page without a word when it takes too much. Run `npm run memory` after adding files or buildings: 315 of 330 MB are used.

## Check a change

```sh
npm ci
npm run check:cloudflare                              # tests, build, dry run
npm run play -- snowboard resort live --size phone    # pictures land in shots/
npm run memory
```

[The playtest notes](playtest.md) list every scene. In a script for `npm run play -- --script`, `window.fallLineTest` can also set `gear('ski')`, `snow('hard')` and `hour('night')`.

## How Cody likes to work

- Short, plain messages without code. Say what changed, what is weak and what he should try.
- He sends screenshots and recordings of what he means. Look at them closely and compare the result with them.
- He notices small things: a tree that looks fake, water that flickers, something that loads late. Compare frames back to back.
- Make the creative decisions and carry on. Give him a preview link, and merge only when he says so.

## Everything so far

| Pull request | What it brought |
| --- | --- |
| 1, 2 | Previews on Cloudflare, and the rules for handing over |
| 3, 4 | The test mode that plays the real game, hint and Deploy icon |
| 5 | The world as one big mountain |
| 6, 7 | New pilot, wingsuit and parachute, walking, stand-up landings, a scored target |
| 8 | Jump, flip and roll, chained stunts, crash camera, checkpoint runs |
| 9 | Real rock on the cliffs, lighter forest |
| 10, 11 | A gondola to ride, houses to walk into |
| 12 | Map, drop points, more starts |
| 13, 14 | Red Rim, then steeper with four canyons |
| 15 | North Icefall: glacier, ice tunnels, ski trails |
| 16, 17 | Two more rings on Ridge line, the ski resort with snowboard, park, lifts and lodge |
| 18, 19 | Far less memory on phones, trees and ledges that show much earlier |
| 20 | New menus and game modes, time trial, landing cheer, camera and control fixes |
| 21, 22 | The Fourteeners, then fuller rivers, rock and woods, tilt, easier menus |
| 23 | Ski or board, time of day, 3D map |
| 24 | Shared handoff and instructions for switching between contributors |
| 25 | Ski and board contact, loaded turns, grabs, spins, snow, follow camera and resort riders |
| 26 | Park lanes and grinds, gesture controls, linked spins, suspension, winter layers and groomed snow |
| 27 | Glades, reverts, spin timing, longer rails and linked tricks, slope camera and pack mounts |
