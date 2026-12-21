# Development notes

## Architecture

- `src/main.js` owns WebGL setup, camera, animation, pointer, keyboard and gamepad input, overlays and the fixed-step accumulator. The simulation advances at 120 Hz independently of the render frame rate, with a 150 ms catch-up limit per frame. Losing focus pauses an active flight.
- `src/run.js` coordinates walking, probing for a nearby drop, launching, landing, scoring and resuming on foot. A blocked movement leaves the pilot on the ground until an explicit jump. The obstacle query combines trees, buildings, masts and bridge volumes with terrain and water checks.
- `src/flight.js` models lift, drag, gravity, rolling, pitch input, wing inflation and parachute deployment. See [flight notes](flight.md). An opening is latched, so a second press cannot cancel deployment.
- `src/world.js` defines the exits and a repeatable terrain grid, 20.48 km per side including distant scenery. The detailed play area is the much smaller corridor between the launch ridge and the landing fields. A nonuniform grid adds detail at cliff edges. Height queries interpolate the same two triangles used to draw each cell. Grid resolution varies by preset. Distant, dry tiles share a coarse index buffer with the same edges.
- `src/landscape.js` draws terrain tiles with baked sun visibility and local concavity. The shader mixes rock, alpine vegetation, snow and haze. The fjord uses a sampled terrain texture for shallow water and approximate reflected ridge occlusion. Clouds, wind ripples and shadows shift over time.
- `src/flora.js` draws seeded spruce and birch crowns into a texture atlas and instances them in camera-facing clusters. Wind bends the sedges. Fine seeded grass appears in patches around the three landing fields and fades near the targets. The forest uses a spatial grid for contact checks.
- `src/bridge.js` builds a steel arch, piers, rails, tunnels and two moving trains with opposite velocities. `src/landmarks.js` adds Norwegian-inspired houses, a waterfront, moving boats, cairns, windsocks and ground targets.
- `src/pilot.js` animates the Blender joint hierarchy and dynamically rebuilds the two arm panels and leg panel between moving anchors. Inflation increases cell depth. A capped airspeed-squared term changes cell depth and ripple amplitude. The canopy changes shape and suspension lines follow the rig as it opens.
- `src/impact.js` takes the pose, linear velocity and pitch, roll and turn rates from flight. Rapier advances 15 mass-weighted rigid bodies at 180 Hz with predictive contacts and up to six solver substeps per tick at high speed. A sweep from outside the terrain checks the limb shapes against the local surface before the first contact step. Elbows and knees use limited hinges. The remaining joints use ball sockets with damped angular stops. Adjacent parts ignore one another. Other parts can collide, and all three fabric panels follow the moving anchors. A local copy of the terrain mesh keeps the joint positions precise. Nearby structures and trees use box and cylinder proxies. Kinematic train cars move on the same clock as the impact camera. Water applies speed-dependent drag and buoyancy per body. The simulation is released on restart.
- `src/replay.js` records trajectory samples at 30 Hz and joint poses during impacts at 60 Hz. It interpolates the pose and regenerates the cloth on demand. `src/player.js` controls seeking, camera presets, free orbit, playback speed and the shorter impact timeline. The run stays in browser memory. Replay never steps the live solver or writes a new score.
- `src/shadow.js` projects an orthographic mask of the current pilot onto the terrain in the direction of sunlight. The mask is 128 px on low settings and 256 px on high. It widens to include the parachute. This pass is skipped at altitude. `src/debris.js` draws chips and cut grass from recent contact samples, including in reverse seeks.
- `src/audio.js` synthesizes stereo wind, fabric flutter, footsteps, canopy deployment, splashes and impacts with the Web Audio API. Speed, bank, ground clearance and submersion affect the mix. It does not capture audio.

## Rendering

- `src/view.js` integrates independent, unbounded yaw and pitch. Camera orientation comes from those angles, preserving the right vector through a pole crossing. A segmented ground test and binary search shorten the orbit in front of an obstruction. The same chase function frames the replay. The right stick uses a radial dead zone of 0.13.
- `src/surfaces.js` loads the sky for image-based lighting and generates textile, shell, enamel and weathered surface maps. The close pilot and lit batches use MeshPhysicalMaterial on High and Ultra with color, tangent normals and packed AO, roughness and metalness. Nonmetals use low or zero metallic response. The land, sky and water use custom shaders. Grass, distant trees and decals use lighter materials.
- `src/landscape.js` blends two scale ranges of stone, the generated granite and `src/talus.js` gravel. Shallow water reflects a height-atlas trace of the valley. The five-layer sky estimates cloud transmission and scattering. The lighting panorama and visible sky are separate. The bright sector and the key light come from the same side of the valley.
- `src/cascades.js` renders 18, 148 and 1,100 metre half-width light volumes. Each is 1,024 pixels square on High or 1,536 on Ultra. Light-space snapping and overlapping four-tap depth filters stabilize the edges. Distant maps refresh less often, with a forced update on a large move. The moving suit uses its own fine shadow and foliage has contact shadows.
- `src/finish.js` composites linear half-float color in one fullscreen pass. Paired depth samples estimate screen-space ambient occlusion. A short radial shutter opens with airspeed, masking close objects. Bloom, mild defocus, a warm highlight grade and cool shadows precede ACES Filmic and sRGB output. Low and Medium render directly. A lost context pauses flight and invalidates the shadow cache on restoration.
- `src/groves.js` adds instanced spruce and birch with leaf cutouts and wind. Distance dithering blends geometry with the forest atlas. `src/scree.js` pools small pieces of granite around the pilot. Larger architecture, train components and pier hardware use separately culled detail batches.
- `src/pilot.js` retains stride phase on push-off. The legs, torso and arms articulate with incidence and stunt angular velocity. The dynamic double skin uses finite differences between adjacent fabric samples for normals and precomputed wave factors. One shared transform hierarchy drives both detail levels, even at impact.

## Rebuild the art

From the repository root, with Blender 4.3.2 on PATH, run the command for the desired asset.

```sh
blender -b -t 2 -P tools/pilot.py
blender -b -t 2 -P tools/stone.py
blender -b -t 2 -P tools/pilot-hi.py
```

The first command exports `public/pilot.glb` with articulated pivots, a helmet and visor, camera, harness, pack, gloves and boots. Preserve the named pivots when changing the asset. The second command generates `public/granite.jpg` using periodic fractal noise, joint patterns, directional relief and cavity shading. The last command builds the high pilot and bakes vertex-level cavity shading. It exports the same pivots with tiled UVs. See the [asset credits](../public/licenses/Poly-Haven.txt) for the external sky and stone sets. Metres and radians are used throughout, with positive Y up and negative Z ahead on launch.

## Verification

Run `npm test` for the Node test suite. The checks cover launch, glide, steering, dive recovery, energy, canopy control, ledge behavior, obstacles, restart and exploration. Twelve complete-world runs start at each site on each of the four presets. They include actual tree, bridge and building collision tests and walk after touchdown. A deterministic input sequence is a game regression check only.

Impact tests load the production pilot GLB and check that a fast ground impact produces a tumble, preserves joint attachment and settles. The water test checks immersion, deceleration and resurfacing. The viaduct test confirms that a moving train deflects the pilot sideways. An oblique cliff test checks the leading glove against the wall. Other checks compare poses at different frame rates, seek across a collision, verify cell deformation and check each camera's position, including during water entry. In the browser, repeat the Eagle Rock flight without deploying to check the crash camera, then try again and check the walking pose.

Browser checks across releases included a keyboard jump, a hard landing and a canopy landing at Eagle Rock, the two camera views, the Birch Ridge viaduct, phone-sized portrait and landscape framing, and a pointer-operated virtual stick and Jump button. Replay checks included a canopy touchdown, a ground tumble, a dive into the fjord, all four camera presets, frame stepping and switching from the short impact timeline to the full flight. Long flight sequences used accelerated stepping during development. The release build contains no time-skip control. Physical iPhone and PC graphics performance and speaker playback have not been measured.

## Current limits

Real-time performance depends on WebGL support and available graphics hardware. Touch devices use a lighter terrain grid and tree budget. The renderer adjusts resolution with recent frame rate. Distant foliage uses flat camera-facing geometry. Thin obstacles, pilot body clearance and canopy contact are approximations. Flight uses a single contact probe until an impact is detected. The short ragdoll sequence uses nearby scenery and does not model injury or parachute entanglement. The cloth is animated procedurally. Wind in the scenery and sound is cosmetic. There is no real weather model, human flight validation or geographic survey data.
