# Fall Line flight checks

## Play it automatically

`npm run play` builds a private copy of the game with test controls, plays it in a headless browser and saves pictures to `shots/`. Open `shots/sheet.png` for all of them on one page and `shots/shots.json` for the speed, height and flight state behind each picture. It needs no graphics card. Flights are simulated without drawing, so all eight scenes take about a minute on two CPU cores. The command fails if the page logs an error or a scene does not end as expected.

```sh
npm run play
npm run play -- glide crash
npm run play -- landing --size phone --detail high --site 1
npm run play -- --help
```

| Scene | What it plays |
| --- | --- |
| `menus` | Title, launch sites and graphics settings |
| `walk` | Start, the jump prompt at the edge and the pause menu |
| `glide` | The leap, a settled glide and the helmet view |
| `stunts` | Tucked dive, climb and barrel roll |
| `landing` | Open canopy, touchdown and results |
| `crash` | Hard landing with the canopy packed, tumble, results and replay |
| `dive` | A full dive into the ground or fjord |
| `live` | A few seconds of the normal game loop, without pictures |

If no browser is found, run `npx playwright-core install chromium` once. To reach a moment that no scene covers, write a short file and pass it with `--script`. The helpers are listed in the `player` function in `tools/play.mjs`.

```js
export default async (g) => {
  await g.takeoff()
  await g.run(14)
  await g.hold('ShiftLeft', 'KeyS')
  await g.run(1)
  await g.shot('inverted')
}
```

The same scene gives the same flight every time, so pictures from before and after a change can be compared. Keep both sets by giving each its own `--out` folder. The tool cannot judge how the controls feel, how it sounds or the real frame rate. Those still need a person and the checks below.

The test controls live in `testControls` in `src/main.js` and exist only in builds made with `--mode harness`. `npm run check:cloudflare` fails if they reach the public build.

## Play a test run

1. Start at Eagle Rock. Drag horizontally, then vertically through a pole. The pilot keeps facing the cliff. The view holds after release. Double-tap the scene, press F or click the right stick to return behind the pilot. Repeat in helmet view and in the air.
2. Walk or run forward. Jump at the prompt without releasing the stick. The last stride continues into the leap. Watch the shoulder spread, knee drive, padded cells and subtle ripples. Release steering for an unpowered glide.
3. Let speed settle. Hold a turn and check that the bank builds, the heading tightens and the speed drops. Hold forward for three or four seconds. Look for hands beside the hips and feet together, then pull back and bank. The membrane should reopen. Watch the positive climb rate fade and check the recorded climb on the results screen. Watch the speed, clearance, camera angle and widening field of view. The wind builds and softens with airspeed.
4. With fully spread wings, hold Shift, either bumper or **Stunt** and steer left, then release. Repeat to the right. Each roll should end on the original side. Use the same modifier with back to invert. Check both axes reverse. Release and repeat to recover. Hold modifier and forward to spiral down. Release to finish the roll.
5. Open the canopy during a maneuver to check that the line tension brings the pilot upright. In a separate run, hit a slope mid-roll, watch the tumble and scrub the impact in slow motion. Confirm that seeking across the impact restores the pose, wing shape and spin.
6. After opening, wait for the canopy to fill and the Stunt button to return on touch. Dive for five seconds, then flare. After leveling off, use the modifier with forward, back, left and right in separate attempts. Look for a front flip, backflip and rolls in the corresponding direction. A held input should perform only one rotation. Try pausing at the inverted point and seeking through the same rotation in replay.
7. Use the three [rock lines](routes.md) to test the gaps. Try Birch Ridge for the overhead steel arch, opposing trains and forest. Try The Needle for a tight valley and snow. Land near the Eagle Rock village to see the piers, timber and boats. Walk close and then away to check detail transitions.
8. Repeat the same route on each preset with **Frame rate** enabled. Changing the preset reloads the level. For a hardware comparison, record the browser, display resolution, rendering resolution, average FPS and stutters on the trees and bridge approach after warm-up. The target on the Acer Predator is 60 FPS on High, about 16.7 ms per frame.

## Measured geometry

Counts are for complete near batches before frustum culling. They describe available geometry. They do not predict perceived fidelity or frame rate.

| Asset | Prior | New High |
| --- | ---: | ---: |
| Articulated Blender pilot | 18,312 | 70,696 |
| Pilot including wing panels and packed or open canopy geometry | 35,736 | 131,825 |
| Close railway bridge | 10,092 | 50,784 |
| Each train | 1,764 | 6,936 |
| Village and piers | 17,126 | 75,140 |
| Six boats | 654 | 5,490 |
| Exit stones across all three launch shelves | 52,920 | 185,640 |
| Six windsocks | 4,800 | 16,200 |
| Six poles | 1,224 | 3,696 |
| Eagle Rock ground within five metres on each axis | 340 | 1,360 |
| Spruce / birch | 2 / 2 | 416 / 464 |

The prior column is the original project baseline. The new compact rig has 14,540 triangles. The complete compact rig with the fabric and canopy has 29,709 mesh triangles before any instancing. The ten rock formations have 175,016 triangles at close range and 38,348 at distance.

The pilot swaps to the compact rig geometry beyond 9 m and returns to the close model inside 7.9 m. High tree crowns transition from full geometry at 39 m to distant cards at 51 m. Ultra extends that transition to 65 m. Dry 65 × 65 vertex tiles step from 8,192 to 2,424 triangles in the distance while retaining all shared boundary vertices. Small props are grouped and culled.

## Evidence and remaining checks

Run `npm test` and `npm run build`. The automated checks exercise every exit at every graphics level, both sticks with synthetic inputs, the launch and flight model, deployment during 747 stunt timings, the Blender hierarchy, joint attachment, replay seeking, surface data, mixer automation and render pass selection.

Run the isolated pilot timing from the repository root with `node tools/profile.mjs`. The redesigned pilot and wing update took approximately 0.39 ms on High and 0.10 ms on Low at the median in one development run. These numbers exclude GPU work, landscape, browser layout, collisions and sound.

Software WebGL checks included the High pilot gliding, tucking, climbing in a bank, approaching the Keyhole, steering the canopy and turning upside down in a backflip. Long sequences used accelerated simulation in a temporary development harness. Low was checked at a 400 × 790 layout during glide and a canopy flip with touch controls visible. After a graphics context loss during hot reload, the browser restored its context and rendered a subsequent maneuver. The game now pauses on context loss, refreshes shadows after restoration and offers a reload on Low. Dedicated GPU performance, iOS touch hardware, real controllers and perceived speaker balance still need physical-device validation. If the frame budget is missed, compare forest draw cost, shadow times and post cost individually before changing those budgets.
