# Development notes

## Architecture

- `src/main.js` owns WebGL setup, camera, animation, pointer and keyboard input, overlays and the fixed-step accumulator. The simulation advances at 120 Hz independently of the render frame rate, with a 150 ms catch-up limit per frame. Losing focus pauses an active flight.
- `src/run.js` coordinates walking, probing for a nearby drop, launching, landing, scoring and resuming on foot. A blocked movement leaves the pilot on the ground until an explicit jump. The obstacle query combines trees, buildings, masts and bridge volumes with terrain and water checks.
- `src/flight.js` models lift, drag, gravity, rolling, pitch input, wing inflation and parachute deployment. See [flight notes](flight.md). An opening is latched, so a second press cannot cancel deployment.
- `src/world.js` defines the exits and a repeatable terrain grid, 20.48 km per side including distant scenery. The detailed play area is the much smaller corridor between the launch ridge and the landing fields. A nonuniform grid adds detail at cliff edges. Height queries interpolate the same two triangles used to draw each cell. The high and reduced grids can differ slightly.
- `src/landscape.js` draws terrain tiles with baked sun visibility and local concavity. The shader mixes rock, alpine vegetation, snow and haze. The fjord uses a sampled terrain texture for shallow water and approximate reflected ridge occlusion. Clouds, wind ripples and shadows shift over time.
- `src/flora.js` draws seeded spruce and birch crowns into a texture atlas and instances them in camera-facing clusters. Wind bends the sedges. The forest uses a spatial grid for contact checks.
- `src/bridge.js` builds a steel arch, piers, rails, tunnels and a moving red train. `src/landmarks.js` adds Norwegian-inspired houses, a waterfront, moving boats, cairns, windsocks and ground targets.
- `src/pilot.js` animates the Blender joint hierarchy and dynamically rebuilds the two arm panels and leg panel between moving anchors. Inflation increases cell depth. Small time-dependent deflections add individual rib motion. The canopy changes shape and suspension lines follow the rig as it opens.
- `src/impact.js` takes the pose, linear velocity and pitch, roll and turn rates from flight. Rapier advances 15 mass-weighted rigid bodies at 180 Hz with continuous collision detection. Elbows and knees use limited hinges. The remaining joints use ball sockets with damped angular stops. Adjacent parts ignore one another. Other parts can collide, and all three fabric panels follow the moving anchors. A local copy of the terrain mesh keeps the joint positions precise. Nearby structures and trees use box and cylinder proxies. Kinematic train cars move on the same clock as the impact camera. Water applies speed-dependent drag and buoyancy per body. The simulation is released on restart.
- `src/audio.js` generates wind, footfall and deployment sounds with the Web Audio API. It does not capture audio.

## Rebuild the art

From the repository root, with Blender 4.3.2 on PATH, run either command to regenerate that output.

```sh
blender -b -t 2 -P tools/pilot.py
blender -b -t 2 -P tools/stone.py
```

The first command exports `public/pilot.glb` with articulated pivots, a helmet and visor, camera, harness, pack, gloves and boots. Preserve the named pivots when changing the asset. The second command generates `public/granite.jpg` using periodic fractal noise, joint patterns, directional relief and cavity shading. The rest of the map is generated in JavaScript. Metres and radians are used throughout, with positive Y up and negative Z ahead on launch.

## Verification

Run `npm test` for the Node test suite. The 34 checks cover launch, glide, steering, dive recovery, energy, canopy control, ledge behavior, obstacles, restart and exploration. The six complete-world runs start at each site on both terrain settings. They include actual tree, bridge and building collision tests and walk after touchdown. A deterministic input sequence is a game regression check only.

Impact tests load the production pilot GLB and check that a fast ground impact produces a tumble, preserves joint attachment and settles. The water test checks immersion, deceleration and resurfacing. The viaduct test confirms that a moving train deflects the pilot sideways. In the browser, repeat the Eagle Rock flight without deploying to check the crash camera, then try again and check the walking pose.

Manual browser checks included a keyboard jump, a hard landing and a canopy landing at Eagle Rock, the two camera views, the Birch Ridge viaduct, phone-sized portrait and landscape framing, and a pointer-operated virtual stick and Jump button. Long flight sequences used accelerated stepping during development. The release build contains no time-skip control. Physical iPhone and PC graphics performance has not been measured.

## Current limits

Real-time performance depends on WebGL support and available graphics hardware. Touch devices use a lighter terrain grid and tree budget. The renderer adjusts resolution with recent frame rate. Distant foliage uses flat camera-facing geometry. Thin obstacles, pilot body clearance and canopy contact are approximations. Flight uses a single contact probe until an impact is detected. The short ragdoll sequence uses nearby scenery and does not model injury or parachute entanglement. The cloth is animated procedurally. Wind in the scenery and sound is cosmetic. There is no real weather model, human flight validation or geographic survey data.
