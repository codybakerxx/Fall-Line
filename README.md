# Fall-Line

**A single-player, open-world wingsuit game for the web.** Walk out to a cliff in a fictional Norwegian fjord, jump, bank through the terrain and land under canopy. Fly any heading or use the orange diamond to find a marked landing field. A safe landing unlocks **Explore on foot**.

## First flight

Choose **Eagle Rock** and press **Start flight**. Walk forward until the jump prompt appears. The pilot stops at the drop. Jump, then release the movement controls for a neutral glide. Watch the clearance readout and use the parachute prompt. Aim for the rings in the waterfront village. Use the camera button to switch between the chase and first-person views.

| Action | PC | Touch |
| --- | --- | --- |
| Walk and turn | W/S and A/D, or arrow keys | Left stick |
| Run | Hold Shift while walking | Use full stick for walking speed |
| Look around | Drag on the scene | Swipe on the scene |
| Jump, then deploy | Space | Jump, then Deploy |
| Bank and turn | A/D | Stick left or right |
| Dive and pull up | W/S | Stick up or down |
| Speed up or brake with canopy | W/S | Stick up or down |
| Change perspective | C | Camera button |
| Pause and choose another site | P or Esc | Pause button |
| Return to launch | R | Pause, then Restart |

A hard landing or collision switches the pilot to a 15-part ragdoll. The camera swings around in brief slow motion as the body tumbles. The wings fold with the limbs. Water adds drag, spray and buoyancy. Press **Space** or **R**, or tap **Try again**, to skip the impact and return to the exit.

The game remembers your best landed distance for each launch in local browser storage. Audio is synthesized locally. Use the sound button to mute it. A full-screen button appears when the browser supports the Fullscreen API.

## Watch a replay

Choose **Watch replay** from the pause menu while airborne or from the results after a landing or crash. The current run stays in memory until you restart, leave the exit or start exploring on foot. No video is recorded or uploaded.

Crashes open at half speed on the last approach and tumble. Tap **Full flight** to see everything from launch or **Impact** to zoom back in. The orange tick marks contact. Drag the timeline to seek and drag the scene to orbit. The camera button cycles through chase, side, overhead and front views. Tap the speed indicator to switch between 1×, ½×, ¼× and 2×.

On a keyboard, press **V** from pause or results. Use **Space** to play or pause, **C** to switch camera and **← / →** to step through the motion. **Esc** returns to the previous menu. Choose **Resume** after reviewing a paused run to keep flying.

## Explore the valley

All three exits share one continuous landscape. The names, elevations, flight model and landing zones are game design choices. **Never use this game to train for a real jump or plan a route.**

| Exit | Elevation in game | Flight line |
| --- | ---: | --- |
| Eagle Rock | 1,040 m | Open water, wooded islets and a village by the fjord |
| Birch Ridge | 925 m | Forested valley and the arch of a railway viaduct |
| The Needle | 1,285 m | Narrow, curving gully between high rock walls |

## Run locally

Use Node.js 22.12+ or 24, npm and a WebGL 2 browser. The two generated assets are included. You only need Blender to change them.

```sh
npm ci
npm test
npm run dev
```

Open the URL Vite prints. For a phone on the same trusted network, use Vite’s Network address. The dev server listens on all network interfaces.

```sh
npm run build
```

Serve the contents of `dist/` over HTTP or HTTPS. The production build uses relative paths and can live under a subdirectory. It needs no API keys, backend, remote textures or CDN. Opening the source HTML with a file URL will not run the module loader.

## Project notes

- [World, assets, controls and verification](docs/development.md)
- [Flight equations, assumptions and measured trajectories](docs/flight.md)
- [Video and photographic references](docs/references.md)
- [Third-party notices](public/licenses)

The art direction targets natural light, rock texture and aerial depth. The landscape uses authored terrain functions and economical foliage geometry. The visuals remain visibly rendered, especially on close passes.
