# Fall Line

**A single-player, open-world wingsuit game for the web.** Walk out to a cliff in a fictional Norwegian fjord, jump, bank through the terrain and land under canopy. Fly any heading or use the orange diamond to find a marked landing field. A safe landing unlocks **Explore on foot**.

[Set up Cloudflare hosting](docs/cloudflare.md) · [Collaborate on the game](AGENTS.md)

## First flight

Choose **Eagle Rock** and press **Start flight**. Walk forward until the jump prompt appears. The pilot stops at the drop. Jump, then release the movement controls for a neutral glide. Watch the clearance readout and use the parachute prompt. Aim for the rings in the waterfront village. Use the camera button to switch between the chase and first-person views.

## Try a climbing turn

Start at Eagle Rock. After the jump, release forward for about 14 seconds. Once you are over open water, hold forward for three seconds. The pilot draws both hands back and brings the boots together. Pull back and bank at the same time. The display switches from glide ratio to **m/s climb** as the wings open and the pilot climbs. Release the controls to glide. The results show **Biggest climb** for your best continuous pull-up.

Under an open canopy, push forward to dive and pull back to flare. More approach speed buys a bigger climb. For a flip, hold the stunt modifier and push forward or back. A low loop can put the canopy into the ground. Try the [sea stacks and two stone arches](docs/routes.md) for closer passes.

## Controls

Use a mouse, a standard-layout gamepad or the touch controls. When using a controller, press a button to wake it. If the browser has muted game audio, tap the sound button to unlock it.

| Action | PC | Gamepad | Touch |
| --- | --- | --- | --- |
| Walk and turn | W/S and A/D, or arrows | Left stick | Left stick |
| Run | Hold Shift | Hold either bumper | Full stick walks |
| Look around | Drag the scene | Right stick | Swipe the scene |
| Center the view | F or double-click | Press right stick | Double-tap the scene |
| Jump, then deploy | Space | A | Jump, then Deploy |
| Bank | A/D | Left stick sideways | Stick sideways |
| Tuck or pull up | W/S | Left stick up/down | Stick up/down |
| Roll in suit or canopy | Shift + A/D | Bumper + left/right | Stunt + left/right |
| Suit invert or recover | Shift + S | Bumper + down | Stunt + down |
| Suit tornado dive | Hold Shift + W | Hold bumper + up | Hold Stunt + up |
| Canopy dive or flare | W/S | Left stick up/down | Stick up/down |
| Canopy front flip | Shift + W | Bumper + up | Stunt + up |
| Canopy backflip | Shift + S | Bumper + down | Stunt + down |
| Switch perspective | C | Y | Camera button |
| Pause | P or Esc | Start | Pause button |
| Restart | R | Pause, then Restart | Pause, then Restart |

The camera keeps its angle through push-off and deployment. On the ground the camera retracts near solid terrain. Turning the view leaves steering under your control. Use the D-pad, A and B to navigate menus.

Give the wings 1.3 seconds to inflate. Hold the modifier and push one direction. Center the stick or release the modifier before starting another roll. A running exit with forward held goes into a dive. Release and press the modifier again for the tornado. Both steering and pitch reverse in inverted flight. A canopy maneuver needs a fresh input after inflation. The chase camera keeps the horizon readable while the helmet camera rolls with the pilot.

## Graphics and performance

Open the sliders on the title screen, or **Pause → Graphics**. Select **Low**, **Medium**, **High** or **Ultra**. Changing presets reloads the terrain at the selected exit and clears the current replay. The **Frame rate** toggle or **F3** displays the active preset, measured frame rate and actual rendering resolution.

Touch devices start on Low. Most desktop browsers start on High. For a quick visual comparison, try the same exit looking down at the path and then turn toward the sun. High and Ultra use a detailed Blender pilot, scanned stone, HDR reflections and three shadow cascades. Post-processing needs a WebGL 2 float color buffer. The engine falls back to direct rendering when unavailable.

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
| Eagle Rock | 1,040 m | Split skerry, wooded islets and a village by the fjord |
| Birch Ridge | 925 m | Forest, the Keyhole and a railway viaduct |
| The Needle | 1,285 m | Curving narrows, the High portal and a forked spur |

## Run locally

Use Node.js 24 (see `.node-version`), npm and a WebGL 2 browser. All runtime assets are included. Blender is only needed to regenerate the pilot meshes and granite tile.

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

- [Test each feature and compare detail levels](docs/playtest.md)
- [Sound design and measured mix levels](docs/audio.md)
- [World, assets, controls and verification](docs/development.md)
- [Flight equations, assumptions and measured trajectories](docs/flight.md)
- [Motion study of 40 public videos](docs/motion-study.md)
- [Three steering routes through the crags](docs/routes.md)
- [Video and photographic references](docs/references.md)
- [Third-party notices](public/licenses)

The art direction targets natural light, rock texture and aerial depth. The landscape uses authored terrain functions and economical foliage geometry. The visuals remain visibly rendered, especially on close passes.
