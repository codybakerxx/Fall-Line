# Development notes

## Architecture

- `src/main.js` owns WebGL setup, camera, animation, pointer, keyboard and gamepad input, overlays and the fixed-step accumulator. The simulation advances at 120 Hz independently of the render frame rate, with a 150 ms catch-up limit per frame. Losing focus pauses an active flight.
- `src/run.js` coordinates walking, probing for a nearby drop, launching, landing, scoring and resuming on foot. A blocked movement slides along the obstacle. He can jump anywhere: with a drop ahead it is a launch, and a low, slow landing without a canopy becomes the `flop` mode, which slides, lies still, gets up and hands back to walking. The obstacle query covers trees, buildings, masts, ropes, cabins, parked cars, rock, terrain and water. It also notes each arch the pilot threads. Seven samples across the parachute can hit a wall, ground or obstacle independently of the pilot. The results track the largest continuous gain in altitude after the launch impulse.
- `src/flight.js` models lift, drag, gravity, rolling, pitch input, wing inflation and parachute deployment. See [flight notes](flight.md). An opening is latched, so a second press cannot cancel deployment.
- `src/world.js` opens the baked mountain: a 10.24 km survey at 5 m and an outer one of 51.2 km at 25 m that meets it exactly at the rim. It answers height questions for physics with the same curve the terrain shader uses, plus half-metre hummocks. It also lists the starts, the landing field and the locked sections.
- `src/ground.js` draws both surveys as one instanced quadtree that slides between levels of detail, so there are no cracks and nothing pops. The surface mixes a ground photograph painted for this mountain with scanned grass, gravel, rock, soil and snow at several scales.
- `src/crags.js` places sculpted rock (arches, spires, bluffs) and scanned boulders, and answers exact contact questions from a distance field for each shape.
- `src/forest.js` places about 306,000 trees of eleven shapes. Near ones are folded cards of scanned boughs with real trunks. Far ones are picked from 64 photographs of the same tree and relit. Both read the same light through the crown, so the change does not show.
- `src/turf.js` grows grass and flowers on the graphics card around the camera on Medium and above. `src/stream.js` draws the stream and its fall. `src/water.js` draws the fjord with waves and traced reflections of the slopes.
- `src/build.js` is the kit for flat-faced objects. `src/resort.js` uses it for houses, the hut, the church, the gondola, trail jumps, riders and boats. `src/village.js` adds farm barns, boathouses, fences, cars, hay and sheep.
- `src/air.js` holds the light, haze and cloud shade that every material shares. `src/sky.js` draws the photographed sky. `src/assets.js` loads the pictures.
- `src/pilot.js` poses the fifteen joints of one skinned body and rebuilds the two arm panels and the leg panel between moving anchors. Inflation increases cell depth. Tuck closes the limbs and gathers fabric at the pinned edges. On foot the arm wings are taken up to the hip. Joint matrices are built in the pilot's own frame, because world coordinates five kilometres out round them to half a millimetre.
- `src/gait.js` is everything on foot. The boots come first: a planted boot is fixed to the ground and the hips, knees and ankles are solved from it, so feet cannot slide at any speed. Stride length comes from the same curve that advances the stride in `src/run.js`, and the footstep sounds use the same phase. It also holds the belly flop and the key poses for getting up, which are fitted so hands, knees and boots meet the ground.
- `src/checkpoints.js` holds the checkpoint courses, the score keeping and the rings of light. The marker on the screen is `beacon` in `src/main.js`.
- `src/target.js` is the one table of rings and points. The paint in `src/ground.js` and `src/turf.js` and the score both come from it.
- `src/outfit.js` loads the prints in `public/pilot/` and makes the materials. The visor is a mirror: each reflected ray walks over the height survey that the ground is drawn from, so it shows the real ridge, fjord and slope.
- `src/canopy.js` animates a double-skin nine-cell wing with 18 air intakes, live brake fans, four risers with links and keepers, toggles, a slider that rides down the lines during opening, and the pilot chute on its bridle. Lines are ribbons that face the camera and never get thinner than a pixel. The line ends follow morph targets. Asymmetric inputs lower the corresponding hand and deform the trailing edge. A brake input pulls both hands down. During acrobatics the camera tracks a point between the canopy and pilot.
- `src/impact.js` takes the pose, linear velocity and pitch, roll and turn rates from flight. Rapier advances 15 mass-weighted rigid bodies at 180 Hz with predictive contacts and up to six solver substeps per tick at high speed. A sweep from outside the terrain checks the limb shapes against the local surface before the first contact step. Elbows and knees use limited hinges. The remaining joints use ball sockets with damped angular stops. Adjacent parts ignore one another. Other parts can collide, and all three fabric panels follow the moving anchors. A local copy of the terrain mesh keeps the joint positions precise. Nearby structures and trees use box and cylinder proxies. Water applies speed-dependent drag and buoyancy per body. The simulation is released on restart.
- `src/replay.js` records trajectory samples at 30 Hz and joint poses during impacts at 60 Hz. It interpolates the pose, tuck and unwrapped roll and loop angles, and regenerates the cloth on demand. `src/player.js` controls seeking, camera presets, free orbit, playback speed and the shorter impact timeline. The run stays in browser memory. Replay never steps the live solver or writes a new score.
- `src/shadow.js` projects an orthographic mask of the current pilot onto the terrain in the direction of sunlight. The mask is 128 px on low settings and 256 px on high. It widens to include the parachute. This pass is skipped at altitude. `src/debris.js` draws chips and cut grass from recent contact samples, including in reverse seeks.
- `src/audio.js` synthesizes stereo wind, fabric flutter, footsteps, canopy deployment, splashes and impacts with the Web Audio API. Speed, bank, ground clearance and submersion affect the mix. It does not capture audio.

## Rendering

- `src/view.js` integrates independent, unbounded yaw and pitch. Camera orientation comes from those angles, preserving the right vector through a pole crossing. A segmented ground test and binary search shorten the orbit in front of an obstruction. The same chase function frames the replay. The right stick uses a radial dead zone of 0.13. After 1.7 seconds without a finger, mouse or stick on it, the view eases back behind the pilot the short way round. On foot the camera rests behind `run.rig`, which follows the body after it turns.
- `src/surfaces.js` generates the woven normal map used on the wings, canopy and webbing. The suit and helmet carry baked colour, normal, occlusion, roughness and metal maps. They use MeshPhysicalMaterial on High and Ultra. The land, sky and water use custom shaders. Grass, distant trees and decals use lighter materials.
- `src/cascades.js` renders three nested light volumes on High and Ultra and one on Medium. Light-space snapping keeps their edges still. Past them, sun, sky and tree shade come from maps baked with the mountain. The moving suit uses its own fine shadow.
- `src/finish.js` composites linear half-float color in one fullscreen pass. A short radial shutter opens with airspeed, masking close objects. Bloom, mild defocus, a warm highlight grade and cool shadows precede ACES Filmic and sRGB output. Low and Medium render directly. A lost context pauses flight and invalidates the shadow cache on restoration.
- `src/pilot.js` retains stride phase on push-off. The legs, torso and arms articulate with incidence and stunt angular velocity. The dynamic double skin uses finite differences between adjacent fabric samples for normals and precomputed wave factors. Low uses a lighter body with smaller prints. The cloth also has a coarse version for distance on High and Ultra.

## Rebuild the art

The mountain, its rock and its trees are built by the scripts in [tools/mountain](../tools/mountain/README.md) and shipped as files in `public/world/`. The pilot, his suit and the parachute's print come from [tools/pilot](../tools/pilot/README.md):

```sh
python3 tools/pilot/build.py
python3 tools/pilot/print.py
```

The first command writes both models and the suit's textures. Preserve the named pivots when changing them. The second prints the wings and canopy. See the [asset credits](../public/licenses/Poly-Haven.txt) for the scans. Metres and radians are used throughout, with positive Y up and negative Z ahead on launch.

## Verification

Run `npm test` for the Node test suite. It opens the shipped mountain from disk and checks the ground, the join between the two surveys, the stream, the lift, the trails, the forest and the starts. The real flight model is flown through all thirteen arches, down the whole line to a landing, and straight ahead on every preset. A deterministic input sequence is a game regression check only.

Impact tests load the production pilot GLB and check that a fast ground impact produces a tumble, preserves joint attachment and settles. The water test checks immersion, deceleration and resurfacing. An oblique test checks the leading glove against rock. Other checks compare poses at different frame rates, seek across a collision, verify cell deformation and check each camera's position, including during water entry.

Run `npm run play` to see the game itself. See [the playtest notes](playtest.md). Speed on a real graphics card or phone, and sound through speakers, have to be judged on a device.

## Current limits

Real-time performance depends on WebGL support and available graphics hardware. Touch devices use a lighter terrain grid and tree budget. The renderer adjusts resolution with recent frame rate. Distant trees are photographs chosen by angle. Thin obstacles, pilot body clearance and canopy contact are approximations. An isolated wingtip graze can miss the torso probe. Canopy contacts use samples along the span. The short ragdoll sequence uses nearby scenery and does not model injury or parachute entanglement. The cloth is animated procedurally. Wind in the scenery and sound is cosmetic. There is no real weather model, human flight validation or geographic survey data.
