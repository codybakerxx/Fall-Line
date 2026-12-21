# Fall Line flight checks

## Play a test run

1. Start at Eagle Rock. Drag horizontally, then vertically through a pole. The pilot keeps facing the cliff. The view holds after release. Double-tap the scene, press F or click the right stick to return behind the pilot. Repeat in helmet view and in the air.
2. Walk or run forward. Jump at the prompt without releasing the stick. The last stride continues into the leap. Watch the shoulder spread, knee drive, padded cells and subtle ripples. Release steering for an unpowered glide.
3. Let speed settle. Hold a turn and check that the bank builds, the heading tightens and the speed drops. Dive for several seconds, then pull up. Watch the speed, clearance, camera angle and widening field of view. The wind builds and softens with airspeed.
4. With fully spread wings, hold Shift, either bumper or **Stunt** and steer left, then release. Repeat to the right. Each roll should end on the original side. Use the same modifier with back to invert. Check both axes reverse. Release and repeat to recover. Hold modifier and forward to spiral down. Release to finish the roll.
5. Open the canopy during a maneuver to check that the line tension brings the pilot upright. In a separate run, hit a slope mid-roll, watch the tumble and scrub the impact in slow motion. Confirm that seeking across the impact restores the pose, wing shape and spin.
6. Try Birch Ridge for the overhead steel arch, opposing trains and forest. Try The Needle for a tight valley and snow. Land near the Eagle Rock village to see the piers, timber and boats. Walk close and then away to check detail transitions.
7. Repeat the same route on each preset with **Frame rate** enabled. Changing the preset reloads the level. For a hardware comparison, record the browser, display resolution, rendering resolution, average FPS and stutters on the trees and bridge approach after warm-up. The target on the Acer Predator is 60 FPS on High, about 16.7 ms per frame.

## Measured geometry

Counts are for complete near batches before frustum culling. They describe available geometry. They do not predict perceived fidelity or frame rate.

| Asset | Prior | New High |
| --- | ---: | ---: |
| Articulated Blender pilot | 18,312 | 65,072 |
| Pilot including wing panels and packed or open canopy geometry | 35,736 | 125,200 |
| Close railway bridge | 10,092 | 50,784 |
| Each train | 1,764 | 6,936 |
| Village and piers | 17,126 | 75,140 |
| Six boats | 654 | 5,490 |
| Exit stones across all three launch shelves | 52,920 | 185,640 |
| Six windsocks | 4,800 | 16,200 |
| Six poles | 1,224 | 3,696 |
| Eagle Rock ground within five metres on each axis | 340 | 1,360 |
| Spruce / birch | 2 / 2 | 416 / 464 |

The pilot swaps to the original rig geometry beyond 9 m and returns to the close model inside 7.9 m. High tree crowns transition from full geometry at 39 m to distant cards at 51 m. Ultra extends that transition to 65 m. Dry 65 × 65 vertex tiles step from 8,192 to 2,424 triangles in the distance while retaining all shared boundary vertices. Small props are grouped and culled.

## Evidence and remaining checks

Run `npm test` and `npm run build`. The automated checks exercise every exit at every graphics level, both sticks with synthetic inputs, the launch and flight model, deployment during 747 stunt timings, the Blender hierarchy, joint attachment, replay seeking, surface data, mixer automation and render pass selection.

Run the isolated pilot timing from the repository root with `node tools/profile.mjs`. On the development machine a High pilot update took about 7.16 ms at the median using the original general-purpose normal calculation on the denser mesh. The specialized grid calculation took 0.57–0.85 ms across two runs. These numbers exclude GPU work, landscape, browser layout, collisions and sound.

The software WebGL preview rendered the High pilot on the cliff, a roll, a tornado dive and a forest pass. Low was checked at a 400 × 790 layout during launch and inversion. After a graphics context loss during hot reload, the browser restored its context and rendered a subsequent maneuver. The game now pauses on context loss, refreshes shadows after restoration and offers a reload on Low. Dedicated GPU performance, iOS touch hardware, real controllers and perceived speaker balance still need physical-device validation. If the frame budget is missed, compare forest draw cost, shadow times and post cost individually before changing those budgets.
