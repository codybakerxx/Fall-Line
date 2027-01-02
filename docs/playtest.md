# Fall Line flight checks

## Mountain biking

```sh
node --test test/mtb*.test.js
npm run play -- --script tools/downhill.mjs --site 3 --size phone --detail low
npm run play -- --script tools/bike-pictures.mjs --site 3 --size desktop --detail high
```

The phone route selects Black Timber, uses taps and swipes, captures three adjacent Superman frames and lands. Check the boot cuffs and the tyre shadows. Watch the weight transfer on a wheelie and stoppie, dismount, mount, preload a hop, reset, tailwhip and switch to helmet view. Take the right gate post and check separation, Get up and Results. Take the first optional balance beam on Ridge Runner, then check the elevation strip and return to Black Timber via map search.

The picture script **replaces all three bike cards** from actual jumps. To limit a retake, set `ONLY=bike-black-timber`. Set `FULL=1` for 1920 × 1080 stills as well. Direct links use `?bike=0`, `?bike=1` and `?bike=2` in menu order.

On a phone, try riding out of an assisted turn. Glide onto grass and check for the freehub when coasting. Scrub the rear tyre on dirt and rock, drag the front brake, and compare the hollow plank beat to the quiet at takeoff. In flight, hold Absorb for the last third. Try a late flip instead. Check that the bike, rider and camera separate at a crash. Check steering with the controls mirrored and on a controller.

## Activity selection and controls

```sh
node tools/hud-layout.mjs
node tools/panel-layout.mjs
npm run play -- --script tools/thumbs.mjs --site 0 --size phone
npm run play -- --script tools/trial-ui.mjs --size portrait2x
npm run play -- --site 32 --size portrait2x --script tools/snow-hud.mjs
npm run play -- --script tools/flick.mjs --site 32 --size phone
npm run play -- --script tools/activity.mjs --size phone
npm run play -- --script tools/activity.mjs --size landscape
npm run play -- --script tools/map-hud.mjs --size phone
npm run play -- --script tools/pipe-jump.mjs --site 31 --size landscape
npm run play -- --script tools/rear-view.mjs --site 0 --size phone
npm run play -- --script tools/rear-view.mjs --site 31 --size landscape
```

The HUD layout check covers 66 screen and safe area combinations, seven action layouts and three map sizes. The snow script checks the positions marked in the Powder Keg pictures, brakes to a stop and uses Walk, Strap in and Skis on. Check that each binding button sits under Jump and that stopping keeps Jump in place. The panel check exercises Pause and results with touch and keyboard navigation at 12 sizes. The trial script flies Ridge line and lands, checks two consecutive frames, opens the small map, toggles view and sound in Pause, pages through results and switches to the park. The 430 × 725 portrait preset renders at double density in Chromium. Verify the live game with Safari's bars open and closed on the phone too.

Check Quick tips on a cold load. The text should describe the current input method. Start a timed run at Storegg. On foot Dive replaces Roll directly above Jump, with matching diameters. In flight the default order from the top is Deploy, tilt pad and Stunt. At 430 × 725 the glass and touch target should both fill the 89 × 146 rectangle. Begin a sideways drag from each end, including near a corner. Check the empty space after Deploy disappears and make sure none of the other buttons move. The low-altitude warning should still appear. The timer and toolbar must stay clear of the stats.

On snow, check that the run name and activity share a line, and that no unsolicited coaching text or joystick labels appear. Grind, Grab and Jump should all be the same size even in landscape. In the park, swipe Grab left for Mute and right for Melon on a snowboard and on skis. Try a long flick up through Grab from Jump. The rider should jump without starting a grab.

Try all four flight modes. Check the objective, regional choices and individual starts. Use the arrow keys and Enter to choose a mode, then Escape to return to the same choice. Pick the last start on a long list and return to it. Check that the list stays scrolled to that start.

Switch between Game, World and Sound. Change equipment and snow, then return to the selected park line. After starting, open Park lines and back out. Open Controls and back out. Choose a different line and check the next pause opens the main choices.

On a fresh visit the corner map starts small. Tap it to open the atlas. After closing the atlas, keep one thumb on the stick and use the corner control with the other thumb to hide the map, show it at full size and minimize it again. Reload after choosing a different size and check it was remembered. Drag outside the size button before releasing to cancel. Tap the eye next to Pause for a hint, then hold it and release. Check the hint disappears while looking back and that the other thumb keeps steering.

Open the Diorama from a launch list and return to the same list. Verify that a triple tap zooms out without briefly zooming in. Cycle the full, compact and hidden controls. On foot and on snow compare a tap with a hold and release. Keep moving while holding the eye arrow, then release outside its bounds. The view should come back without changing your course.

## Play without a network

```sh
npm run play -- --site 31 --size phone --script tools/downloads.mjs
npm run build
node tools/offline-check.mjs
```

The first command photographs the title button, installer and ready screen. The second and third use the public build and a temporary Chromium profile. They corrupt a terrain response, resume, update a saved layout without downloading any more terrain, remove and repair a file, then interrupt a different release. After a full browser restart with HTTP caching disabled and the server refusing all game requests, the test checks every file, opens Places, rides the Superpipe, measures the three snow buttons and opens the normal Home Screen address.

On iPhone, add the icon first, launch it and download there. Pause, rotate and resume. Check the percentage in portrait and landscape. At **Ready offline**, quit the app, enable airplane mode with Wi-Fi off and launch from the icon. Try a BASE start and a park run. Repeat in Safari if testing the browser copy too. Check that **Remove download** takes two taps and preserves records.

## Listen on the mountain

```sh
npm run play -- --script tools/sound-controls.mjs --site 31 --size phone
npm run play -- --script tools/listen.mjs --site 19 --size phone
npm run play -- --script tools/sound-preview.mjs --site 0 --size phone
```

The first pass checks the first tap, all 18 channel mutes, slider drags, scrolling from a slider, audio gain, keyboard adjustments, screen rotation, the master, pause settings and a full reload. The second checks the real decoders and sound sources at Blue Fork, in the lodge and by the railway. The third meters all 18 previews from pause, checks master mute, switches between channels and tests for silence on exit. The offline test above measures output before and after mute for the menu and Superpipe.

On a phone, tap the speaker first on the title screen. Leave the score playing while browsing Places, then start a run. Listen for a smooth fade to the local environment. Compare the speaker and headphones, return from the lock screen and try a cold start in airplane mode. Check that the game remembers your choices. Compare a fast close pass by a conifer with a direct brush. In flight, roll left and right, deploy and glide low over trees in daylight. At Old mill listen for the double whistle. Turn off only Steam whistle and check the wheels still sound.

## Play it automatically

`npm run play` builds a private copy of the game with test controls, plays it in a headless browser and saves pictures to `shots/`. Open `shots/sheet.png` for all of them on one page and `shots/shots.json` for the speed, height and flight state behind each picture. It needs no graphics card. Flights are simulated without drawing, so all the scenes take a few minutes on two CPU cores on Low and longer on High. The command fails if the page logs an error or a scene does not end as expected.

```sh
npm run play
npm run play -- glide crash
npm run play -- line --size phone --detail high
npm run play -- --help
npm run play -- --site 3 --size desktop --detail low --script tools/alpine-pass.mjs
npm run play -- --site 3 --size desktop --detail low --script tools/lift-pass.mjs
```

The alpine pass records consecutive meadow frames, a later gust, two paths, loose gravel, a shaped jump and a view over the valley. Compare the same camera on High. The ground should stay put under the grass. Watch for missing stones on turns, bright edges along paths and dust above water. Use `VIEWS=meadow,gravel` for a shorter run.

The lift pass checks a terminal dive, a fast crossing in the opposite direction, deployment below the rope and a moving cabin hit. Check that the sail briefly catches before it separates. Use the `gondola` scene to exercise boarding and exits too. On a phone, also check smoothness, battery use and control feel under sustained play.

### Dirt, buildings and mountain traffic

```sh
npm run play -- --site 3 --size landscape --detail low --script tools/ground-check.mjs
npm run play -- --site 3 --size desktop --detail high --script tools/mountain-motion.mjs
npm run play -- --site 30 --size landscape --script tools/visitors.mjs
npm run play -- --site 0 --size landscape gondola foot house crash
```

The ground check waits for a fall on dry grass, taps Get up without opening Pause and measures the gap between Reset and Pause. It then checks the jump near the arch, the shelf at Utsikten and two charged jumps at the barn. The longer run-up must land on the slates. The shorter jump should stop at the eave and drop outside. Inspect the consecutive frames at both contacts. The last three approaches pass the church spire at 120 m/s. Expect a clear pass at 1.5 m to the side, an arm strike at 0.5 m and a direct impact on centre.

The motion check follows an occupied cabin, a jump, the landing, a skier and patrol. A walker blocks a rider's line and a fast wingsuit crossing tests an impact. Set `VIEWS` to a comma-separated subset of `gondola,passengers,jump,landing,carve,patrol,crossing` to isolate scenes. `FULL_HD=1` captures one 1920 × 1080 frame per camera on High. The default includes adjacent frames.

On a phone, hold the stick into a wall, turn to free the shoulder, then run up and down the slope. Check the foot roll and the difference between a short hop and a charged sprint. Try boarding with other passengers, looking around and stepping off at the next station. The rider should stay in the aisle as the cabin rocks.

### Check the Storegg glide

Run `npm run play -- --site 0 --size landscape --detail low --script tools/storegg.mjs` to see the ridge, valley and fjord. The four valley shots are successive simulation frames. After the second, the harness requests an 8% drop in resolution, then full resolution again. Inspect the hillside on the left and the pale chute above the right wing. Look for a sudden change across a whole stand of trees, a flash of black or a band of stones appearing all at once. The terrain uses the normal frame budget for these shots.

Run `npm run play -- --site 0 --size phone --detail low --script tools/treetops.mjs` for the lower pass. After the launch the pilot moves to a fixed point west of the ravine. The glide descends over the crowns from around 100 m to under 45 m above the ground. Watch for a gap as full branches replace the distant tree images.

Run `node tools/tree-distance.mjs` for the isolated fir check and `npm run perf:check` for the five phone views. On a slow software renderer, `PLAY_TIMEOUT` sets the browser wait in milliseconds without changing in-game timers or performance limits.

### Available scenes

| Scene | What it plays |
| --- | --- |
| `menus` | Title, every way to play with its places, settings, from side to side, starting from the title, pause menu and controls |
| `walk` | Start, the jump prompt at the edge and the pause menu |
| `foot` | Stroll, sprint, turn, look around, then a belly flop on level ground and getting up |
| `glide` | The leap, a settled glide and the helmet view |
| `moves` | Jump, flip off the cliff into a dive, jump and roll on the grass |
| `stunts` | Tucked dive, climb, barrel rolls held into backflips, then upside down with straight back |
| `checkpoints` | The ridge line, ring by ring, with the marker and the points |
| `line` | An automatic pilot flies the arches from the cliff to a landing at the village |
| `gondola` | Up the ramp, into a cabin, out of the window, and up to the top station |
| `house` | Up the steps, a tap on the door, living room, kitchen, upstairs and out on the balcony |
| `anywhere` | Start here from the air, a crash, the results, a replay, a landing, a checkpoint run, the snowboard and the chairlift, with the clock running |
| `map` | The whole map, a pin, zooming in, standing there, dropping in from above |
| `canyon` | Off Red Rim and down the Narrows through the rocks, opening over the beach, then on foot at four starts |
| `winter` | Off the crest, through the ice cathedral and the whole tunnel, out below the glacier, then on foot at five starts |
| `fourteeners` | Off Monarch Peak, through five holes in the rock, onto the target by Mirror Lake, off the landing stage into the water, then on foot at five starts |
| `snowboard` | Powder in the Bowl, a backflip off a table, a rail, into the trees and up again |
| `resort` | The chairlift, then through the front door of the lodge, to the fire, the bar, the gallery and the deck |
| `landing` | A steep canopy dive, a flared landing beside the target, packing the parachute and walking on |
| `target` | A landing on the rings, the cheer, packing up, then the points and walking on |
| `crash` | Hard landing with the canopy packed, tumble, results and replay |
| `water` | Splashdown in the fjord |
| `live` | A few seconds of the normal game loop, without pictures |

If no browser is found, run `npx playwright-core install chromium` once. To reach a moment that no scene covers, write a short file and pass it with `--script`. The helpers are listed in the `player` function in `tools/play.mjs`.

### Stick, branches and balloon contact

```sh
npm run play -- --script tools/thumbs.mjs --site 0 --size phone
npm run play -- --script tools/stick-release.mjs --site 3 --size phone
npm run play -- --script tools/stick-release.mjs --site 3 --size landscape
npm run play -- --script tools/snow-boundary.mjs --site 55 --size phone
npm run play -- --script tools/branches.mjs --site 55 --size landscape
npm run play -- --script tools/balloon-hit.mjs --site 43 --size phone
```

- Pull Jump down to sprint from a standstill. Lift to stop, or flick up to jump once. Test the tilt pad while steering. Touch off centre, drag straight up and down, then drag halfway right, hold, and slide left through neutral. Check that only horizontal motion changes lean. Try a quick swipe, a second finger and a pause during a hold. Switch on **Tilt pad on left** in Settings → Game and turn the phone sideways. Deploy, let the canopy inflate fully, repeat the tilts and switch back to the right. Both sides should ease back to level when released.
- Check that the white knob follows the steering finger from center to rim without clipping at full brake. Lift your steering thumb with a second finger down, cancel a gesture and switch apps. The stick should center when released, and the next touch should work.
- Ride off each shoulder of the resort into the woods. Check the board stays on the surface where the snow is continuous, including on a steep traverse.
- Pass the same spruce on a board and in flight. Listen on headphones for a brighter, shorter rustle at speed. A trunk hit should still cause a fall.
- Jump out of the balloon through the door. Hit the envelope and then the basket from outside. Check the dent, rebound and gentle basket swing. Let the whole fall play. The two scripted runs end in the woods and in a pool below the falls. Scrub to the end of each replay and check that the camera clears the bank. Listen for the initial hit and the later splash. Try a drifting balloon too.


### Snow contact and tricks

Run these in sequence. Each one starts its own copy of the game. Check the pictures before the next run or give each a separate `--out` folder.

```sh
npm run play -- snowboard resort live --size phone
npm run play -- --script tools/carves.mjs --size landscape
npm run play -- --script tools/powder.mjs --site 32 --size phone
npm run play -- --script tools/bowl-turns.mjs --site 32 --size portrait2x
npm run play -- --script tools/touch-tricks.mjs --site 31 --size portrait2x
npm run play -- --script tools/rail-sweeps.mjs --site 31 --size phone
npm run play -- --script tools/freestyle.mjs --site 31 --size phone
npm run play -- --script tools/hold-turn.mjs --site 31 --size phone
npm run play -- --script tools/hold-turn.mjs --site 31 --size landscape
npm run play -- --script tools/contest.mjs --site 31 --size phone
npm run play -- --script tools/arena.mjs --site 31 --size desktop --detail high
npm run play -- --script tools/atlas.mjs --site 31 --size phone
npm run play -- --script tools/diorama-touch.mjs --site 31 --size phone
npm run play -- --script tools/atlas-links.mjs --site 31 --size landscape
npm run play -- --script tools/visitors.mjs --site 30 --size landscape
npm run play -- --script tools/spectators.mjs --site 31 --size landscape
npm run play -- --script tools/edges.mjs --size phone
npm run play -- --script tools/edges.mjs --size desktop
npm run play -- --script tools/flick.mjs --size phone
npm run play -- --script tools/grab-wings.mjs --size phone --site 31
npm run play -- --script tools/grab-wings.mjs --size landscape --site 31
npm run play -- --script tools/quickspin.mjs --size phone --site 32
npm run play -- --script tools/parkplay.mjs --size phone --site 31
npm run play -- --script tools/venue.mjs --size phone --site 31
npm run play -- --script tools/trickline.mjs --size phone --site 31
npm run play -- --script tools/glades.mjs --size phone --site 54
npm run play -- --script tools/slopes.mjs --size phone --site 32
npm run play -- --script tools/carry.mjs --size desktop --site 32
```

`freestyle` uses the touch controls through a pipe run. Compare light and full pushes, 22° flicks to either side and the frame pairs at the apex. The return arrow takes you back to the first wall. Hold the same two angles at 30% and release before reentry. Then check the nose slide, lipslide and tail press on the rails. The press should ease the view sideways and a slide should leave it behind the rider. Try changing direction partway through an air, including while holding Grab.

`hold-turn` checks that Big Air spins, flips and corks keep going on descent. Release with a second to spare for the assisted landing. Try a late release too, which can still end in a fall. On the box and double rail, hold Grind with the right thumb and pivot with the left. Center the stick between turns and sweep it back. Check that the rider keeps the press and can stop between quarter turns.

`contest` follows Pro Line over the finish and through the banked turn to the cliff and the target. `arena` looks at the course from outside including after dark. Inspect the markings at the lip, the height of the lights and the view of the landing over the rider.

`diorama-touch` pans around the rider with one finger, adds a second for rotation, tilt, pinch and twist, then goes back to one finger. Check for a steady center during rotation and make sure that lifting a finger never acts like a tap. Tap the rider to focus.

`atlas` pans, pinches, finds the rider and restarts. `atlas-links` types into search, starts on skis, releases a loaded jump over the map, resumes on the snow and switches to a checkpoint flight. Repeat in helmet view and check the rider is visible in Diorama. Try a custom start and restart there with the circular arrow.

`visitors` checks the moving riders and ski patrol. Pass a stopped skier and ride into a moving one to compare both reactions. Wait on a groomer ahead of a skier. They should check their speed and resume when the way is clear. A late crossing still knocks a rider down.

`spectators` looks over the boards at the finish. Look for gloves touching, a raised phone, moving mittens and boots planted under the jacket. Compare the first two images one frame apart. Look for people behind the padded panels in `freestyle` too.

`quickspin` sends a tap on Jump and a short press about two thirds of the way out on the stick. It tests both events between frames, then delays steering by 130 and 200 ms. It repeats on keyboard and on both sets of gear. Check the three consecutive frames for movement against the background and the early direction label.

`powder` rides straight, carves both ways and brakes. Compare the three pictures of the same right turn with both effects, just the groove and just the airborne snow. Look for a low wake on the straight and a higher fan outside the turn. Ride down Raven Glades long enough to replace the first 420 samples on Low. There should be no line stretching back across the hill.

`bowl-turns` double-taps the rider in The Bowl. Check a full toe turn, the brief rise in the middle, and a low heel turn. At 60 km/h the board should change edges about every 1.6–1.8 seconds. Try steering, then flick up to exit.

`touch-tricks` moves up first on both buttons. The single diagonal should produce a nose slide on the box and a Method on Big Air. Check both scores and the halfway point of a held jump after 0.55 seconds.

`rail-sweeps` uses touch on the first box and the next rail. The first half of each arc arrives between physics ticks. Check the rotation direction, the live angle near 85° while the feet are catching up, the completed 360°, the score at dismount and the ride away. By hand, try a quarter turn, a brief pause, a reversal and a jump off the bar.

`flick` checks that Grind, Grab and Jump share a center line with space between them. It taps to skate, drags Jump down and flicks up onto Grab without lifting. Only the jump should trigger. It then sends two touches for a right spin through Indy, Melon, Mute and Nose grab before a switch landing. Inspect which boot lifts and check knee clearance as each grip changes.

`grab-wings` remembers where Grab was just after takeoff on Big Air. When Wings appears, it presses that same spot, checks Mute on the left and Melon on the right on both sets of gear, swipes across Wings, releases and grabs again. Check the snowboard landing and the held ski grab through the height threshold. Only the final direct tap on Wings should start flight.

`venue` checks the Big Air and Superpipe menu starts, rides both walls, then switches in Pause to land a loaded, grabbed 180 off the stadium kicker. Check the rim stays visible and the landing comes into view near the apex. On the first center rail coast off the end. Wait for contact, steer one lane over and straighten before the next ramp. Repeat at full tuck. Watch for any burst of speed on exit.

`parkplay` switches lines on the park start card, coasts into all six center features from Terrain park, checks a nose and tail slide, then uses Pause to start at the jumps on skis. Inspect the two landings after a 360 Safety. On a phone, repeat with each lane button on the home screen and with the device sideways. Try a diagonal Jump flick, then a light trim against the spin.

`trickline` uses the keys to spin onto the first long box, rotate along it and pop off into a Melon. Check that the three parts score together. On the phone setting it then circles the touch stick to ride switch and presses Z to turn back. Try both directions by hand. The board should skid round on the snow while the camera keeps looking downhill. Sweep from speed to brake in a half circle and hold it there. He should stop without a revert.

`glades` weaves through Fir Glades (site 54) on skis and Raven Glades (site 55) on the board. Follow the dashed purple lines on the map back to Elk Glade and Viking. On a phone, stop across a steep bank, start again and ride over a roll. Watch for the camera jumping into the helmet or bobbing on landing.

`slopes` draws five consecutive frames on skis in the Bowl and five on the board below the summit. The camera should stay behind the rider and rise smoothly when the terrain slopes up behind him. Compare the helmet against the horizon and look for any flashes of the inside of the jacket.

`carry` shows the pack from behind and from the side, then walks and straps in on each set of gear. Check that the bindings face out, the poles travel with the skis and the scarf, elbows and heels clear the gear as he moves.

`carves` compares both sets of gear on the same slope. Check the edges against the snow and the boots against the bindings, including the transfer and the first tracks after landing. `edges` steps through the change of direction one frame at a time and sends two simultaneous touch points or keyboard events. The rider must spin right, take a Mute to the left, release and ride out. The desktop scene then feeds the normal gamepad loop a right spin and a left swipe for Mute on skis, releases the bumper before the stick, and checks the landing. Repeat that move on hardware with LB and the right stick. Check that the camera stays steady until the stick returns to centre.

```js
export default async (g) => {
  await g.takeoff()
  await g.run(14)
  await g.hold('ShiftLeft', 'KeyS')
  await g.run(1)
  await g.shot('inverted')
}
```

`g.follow(picks)` hands the stick to the automatic pilot in `tools/ace.js`, and `g.fly(seconds)` moves the clock to that moment of the flight. `g.view(eye, look)` puts a free camera anywhere.

The same scene gives the same flight every time, so pictures from before and after a change can be compared. Keep both sets by giving each its own `--out` folder. The tool cannot judge how the controls feel, how it sounds or the real frame rate. Those still need a person and the checks below.

The test controls live in `testControls` in `src/main.js` and exist only in builds made with `--mode harness`. `npm run check:cloudflare` fails if they reach the public build.

## Play a test run

1. Start at Storegg. Drag horizontally, then vertically through a pole. The pilot keeps facing the cliff. Let go: after about two seconds the view drifts back behind him. Look aside and push forward: he should run where the camera points. Double-tap the scene, press F or click the right stick to return at once. Repeat while running, in helmet view and in the air.
2. Push the stick a little, half way and all the way: stroll, jog, sprint. Run circles and turn on the spot. Watch the boots: they should not slide. Press Jump, then again in the air for a flip with the stick forward, back and to a side. Use Q or controller B to roll on foot and out of a jump. Press Dive away from the edge for a belly flop and wait for him to get up. At the cliff, tap Jump three times in a row: jump, flip, dive. Then run to the edge. Jump at the prompt without releasing the stick. The last stride continues into the leap. Watch the shoulder spread, knee drive, padded cells and subtle ripples. Release steering for an unpowered glide.
3. Let speed settle. Hold a turn and check that the bank builds, the heading tightens and the speed drops. Hold forward for three or four seconds. Look for hands beside the hips and feet together, then pull back and bank. The membrane should reopen. Watch the positive climb rate fade and check the recorded climb on the results screen. Watch the speed, clearance, camera angle and widening field of view. The wind builds and softens with airspeed.
4. With fully spread wings, hold Shift, either bumper or **Stunt** and flick left, then right. Each flick is one roll. Hold the direction: the rolls should run on without a stop and end the right way up when you let go. Move the stick to another direction without letting go of the button, and back again. Try the corners: forward for a tornado, back for a backflip. Push straight back to fly upside down, and the same again to recover. Nothing else may leave him upside down. Three or more in a row show a message.
5. Open the canopy during a maneuver to check that the line tension brings the pilot upright. In a separate run, hit a slope mid-roll, watch the tumble and scrub the impact in slow motion. Confirm that seeking across the impact restores the pose, wing shape and spin.
6. After a crash, drag the view round while he tumbles and after he lies still, pinch to move closer, and open the results yourself. After opening, wait for the canopy to fill and the Stunt button to return on touch. Hold forward for five seconds: the wing should tip over and the speed pass 140 km/h. Pull back fully for a climb, or gently to skim level. Land three times: with a flare just above the ground, without one, and out of a dive. Only the last should crash. Try the rings: he should cheer, pack up and then show the points, and **Walk around** should set him back on his feet. After leveling off, use the modifier with forward, back, left and right in separate attempts. Look for a front flip, backflip and rolls in the corresponding direction. A held input should perform only one rotation. Try pausing at the inverted point and seeking through the same rotation in replay.
7. Try the [arches](routes.md). Check that each one counts once and that the rock stops you where it looks solid. Land by the village, walk through it, then up the ramp into the valley station. Walk into an open cabin or press the button. Look out of every window, walk out at a platform, stay in past one, skip ahead, and jump out halfway up. Look for trees, rocks or shadows that change as you come closer.
8. Open the map and pinch from the whole mountain down to one house. Turn it with two fingers and with the compass, lean it over and lay it flat: does the ground stay under your fingers? Find a run by name and ride it from the top. Put down pins on a slope, in the woods, on a roof and in the fjord, and start there. Go into three different houses: tap the door, walk up the stairs, step out on the balcony, close the door behind you. Fly off Red Rim, drop into the Narrows and follow the river through the rocks to the beach. Try the other three canyons, the towers and the fins. Listen for the falls. Look for places where the red country meets the green in a line.
9. Do the same on the winter side. Go down over the top first: between the horns, through the frozen waves, along the ridges and over the snow hills. Is there always something ahead, and is it steep enough? Then fly into the glacier and take a different way at each fork. Is there time to see the fork and choose? Look out for columns. Turn the view every way in there and crash on purpose: the camera has to stay under the ice. Fly down one of the long crevasses under the snow bridges. Walk to the edge of a narrow one and jump in. Walk over the top of a tunnel, then through it. Look for places where snow and ice do not meet. Come in over the last trees with some height left, the snow field is behind them.
10. Start at Monarch Peak and fly the valley down to Mirror Lake, once high and once low through the holes. Is there always something ahead? Do the lakes look like water from far off, at a low angle and from the landing stage? Look for shores, snow patches and flower beds that change as you come closer. Then walk: from the trailhead up the trail for a few minutes, over a footbridge, past a sign, through the aspens. Wait for hikers and see how they walk. Wade into a lake, jump off the landing stage, look at the tents, the mill and the mine from close by. Fly off the North face and look for the line where the red summits meet the green side, the red country and the glacier.
11. Start at Resort summit and ride down without stopping. Does a carve feel like an edge that holds, and a brake like one that slips? Let go of the stick in the middle of a turn: does he run straight on? Leave the run into the deep snow: is the board still in sight? Look back at your track. In the terrain park, wind up before the lip and let go on it: is it clear when the pop was good? Spin, flip, grab, and let go of the stick in time to land. Come onto a rail slowly, then turn the board across it. Try the half pipe from wall to wall. Fall on purpose. Now the same on skis. Stop with the stick pulled back: do board and skis come round across the slope? Stand, tap the picture and get going again. Tap Jump, then hold it for a second: is the difference clear, and does the jump look like legs that push off? Hold Grab and go once round with the stick. Ride once in every light, and once with **Day into night** from start to end: look for shadows that jump, trees that glow and places without any light. Ride the first lift, look round, and skip the rest. Walk through the lodge, up the stairs and out on the deck.
12. Go through every way to play and every tab. Scroll fast over the tiles: nothing may start by itself. Fly a time trial twice and compare the splits. Double-tap and pinch all over the page on a phone: it may not zoom.
13. Repeat the same route on each preset with **Frame rate** enabled. Changing the preset reloads the level. For a hardware comparison, record the browser, display resolution, rendering resolution, average FPS and stutters over the forest and the village after warm-up. The target on the Acer Predator is 60 FPS on High, about 16.7 ms per frame.

## Work per frame

Measured with `cost()` in the test build at places on the cliff, in the forest, the village, a furnished house, the ski resort and all over the red country and the winter side, all passes included. It describes the load. It does not predict a frame rate.

| Preset | Triangles, millions | Draw calls |
| --- | ---: | ---: |
| Low | 0.4 to 1.7 | 64 to 210 |
| Medium | 0.6 to 3.6 | 67 to 310 |
| High | 1.1 to 9.4 | 133 to 600 |

The most on High is on the terrace in front of the lodge.

## Memory on a phone

Safari on an iPhone shuts a page down when it takes too much memory and shows "A problem repeatedly occurred". Nothing appears in the console. `npm run memory` opens the game on Low, prints the script memory at the worst moment of loading and once it is open, and fails over the limits written at the top of `tools/memory.mjs`. Run it after adding buildings, pictures or data files. It cleans up before every look, so the numbers are steady from run to run and leave out what is thrown away between two looks. It measures Chromium, not Safari, so compare the numbers with each other rather than with what a phone allows.

- On Low and Medium the copy in main memory goes once the graphics card has a mesh or a picture (`src/thrift.js`). Pass a new static mesh through `release`, and name the attributes that are written again later. A lost graphics context then means loading the page again.
- A `Builder` that makes many things in a row should `flush()` between them.
- Do not hold on to a whole unpacked file for a small part of it: slice the part.
- `fall-line.opening` in local storage is set while the game opens. If it is still there on the next visit, the last one was shut down, and the game goes to Low.

## Evidence and remaining checks

Run `npm test` and `npm run build`. Then run `npm run play` on High at desktop size and on Low at phone size, and look at the pictures.

Run the isolated pilot timing from the repository root with `node tools/profile.mjs`. It excludes GPU work, landscape, browser layout, collisions and sound.

The pictures come from a software renderer, so frame rate on a real graphics card, iPhone performance and heat, controllers and speaker balance still need a device. If the frame rate is low, compare presets with **Frame rate** on before changing any budget.
