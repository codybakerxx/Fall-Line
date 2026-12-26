# The ski resort: skis and the snowboard

The resort lies east of the glacier, from 1,890 m down to the frozen bay. Two chairlifts lead up it with the lodge halfway, at 1,018 m.

Skis or a snowboard: choose on the title screen, under **Time and snow**, on the card of a run, or with the button under the small map when he stands still. He changes out of the wingsuit when he straps in, into a cobalt jacket, black trousers and a helmet with goggles, and back again when he opens the wings.

## Riding

The stick is his body, the jump button is his knees, and what comes of it is speed, timing and the shape of the snow.

| What | PC | Gamepad | Touch |
| --- | --- | --- | --- |
| Strap in on any snow, walk when he stands | B, or E | X, B | The button above Grab |
| Push off, with the back foot or with the poles | F, or W | Stick up | Tap the picture, or stick up |
| Carve, spin in the air, turn across a rail | A / D | Left stick sideways | Stick sideways |
| Tuck, front flip in the air | W | Stick up | Stick up |
| Turn across and brake, backflip in the air | S | Stick down | Stick down |
| Jump. The longer it is held, the higher | Space | A | Jump |
| Grab, a different one for every way of the stick | Hold Shift | Hold LB | Hold Grab |
| Open the wings with 14 m of air below | X | RT | Wings |

| Stick, with Grab held | Snowboard | Skis |
| --- | --- | --- |
| Middle | Indy | Safety |
| Up | Nose grab | Nose grab |
| Up right, right, down right | Japan, Mute, Crail | Blunt, Mute, Stale |
| Down | Tail grab | Tail grab |
| Down left, left, up left | Stalefish, Melon, Method | Japan, Mute left, Critical |
| With Jump held as well | Rocket air | Truck driver |

- A tap on Jump is a hop of a hand or two. Held for a second it is 2.7 m, from flat snow. Off a ramp that already throws him the jump adds less.
- Move the stick while you hold a grab and he changes from one to the next.
- Lean while you hold the jump and he leaves the ground already spinning.
- A turn ends when you let go of the stick. Half a push is half a turn.
- Pulled back, the stick swings the board or both skis across the way he goes. He slides on the edges and throws up snow until he stands.
- Only what you push after leaving the snow makes a trick. A stick still held from the last carve does not.
- Letting go up to a sixth of a second after the lip still counts.
- With the stick in the middle he looks for the landing by himself. The board has to come down roughly along the way he goes, and the right way up.
- A skier who slides off tails first steps round. One who lands a half spin goes on backwards.
- Snow that nobody has groomed swallows the board, slows it and forgives a hard landing.
- After a fall he gets up where he lies.
- Tricks that follow within 0.4 seconds count as one, and are worth more together. The best one is remembered.

## Time and snow

The sun button on the title screen, or **Pause → Sky, snow**.

- **Time of day:** Day, Morning, Golden hour, Dusk, Night, or a day that passes into night in eleven minutes. After dark there are a moon, stars and northern lights, lamps along the blue runs and in the park, lit windows, and a lamp on his helmet.
- **Snow:** Groomed; New snow, a foot of it on every run; Hard and fast, where edges hold less and it runs further.
- **No falls:** whatever he hits or however he lands, he stays on his feet.

## The maps

The one in the corner shows runs, lifts, houses and the next target. A tap opens the big one: tilted, turned with two fingers or by dragging the compass, on paper or as a photograph, with the runs in the colours of their signs or by how steep they are. **Find a run, lift or place** lists all of them with length, drop and steepest pitch. The card of a run starts him at its top.

## Where to go

| | Length | Drop |
| --- | ---: | ---: |
| Long Run (blue), summit to lodge | 2,100 m | 875 m |
| Home Run (blue), lodge to village | 2,260 m | 940 m |
| Fall Line (black) | 1,580 m | 745 m |
| West Wall (black) | 780 m | 360 m |
| Old Pine, Viking, Elk Glade, Lodge Run, Short Cut, Tree Run, Straight Up (red) | 350 to 1,010 m | 155 to 415 m |
| The Bowl, Pillows, Powder Keg, Ghost Trees, Fjord Side, Last Light (powder, only signs) | 270 to 730 m | 130 to 325 m |

The terrain park runs down to the lodge: five tables from S to XL on the right, two rows of boxes and rails on the left, then a half pipe of 176 m. There are side hits and fallen trunks to slide along the other runs.

North Fall Lodge has two doors. Inside are the fire, the bar, board hire, long tables under the big window, and stairs to the gallery with a pool table and books.

## How it is made

The painted light of the mountain belongs to half past ten. For any other hour `daylight.js` walks from every point of the map towards the sun, on the graphics card, and writes a new picture of light and shade; while the day runs it does so a strip at a time. The sky keeps the clouds of its photograph and gets new colours. **Day** uses the painted light as it is.

On **Low** the ground is drawn from corners 3.3 m apart. `ground.drawn(x, z)` says how high it looks there, and board, skis, poles and tracks go by that.

| File | What it knows |
| --- | --- |
| `src/board.js` | The physics: edges, slip, drag, loose snow, take-off, spin, landing, rails. Draws nothing |
| `src/park.js` | The shape of every table, pipe, box and rail. `over(x, z)` is the snow piled on the ground there, `rail()` finds a bar |
| `src/parkview.js`, `src/piste.js` | How the park looks, and signs, snow guns and groomers beside the runs |
| `src/stance.js`, `src/kit.js` | How he stands on a board or on skis, the grabs, the gear itself, the track and the spray |
| `src/daylight.js` | The time of day: a table of hours, the shadows of the ridges for each, lamps |
| `src/runs.js`, `src/map.js` | Lengths and slopes of the runs and lifts, the 3D map and the one in the corner |
| `src/tracks.js` | Tracks as ribbons that only shade the snow under them, and powder in the air |
| `src/riders.js`, `tools/riders.mjs` | The other riders. They were ridden once with the same physics and are played back |
| `src/slopes.js` | Lifts, riders, falling snow |
| `src/lodge.js` | Plan, shell and rooms of the lodge, on the same system as the houses |
| `src/run.js` | The modes `board` and `chair` |

`world.height` has little waves in it that the survey cannot hold. The board rides on `world.base`, without them, and the picture puts them back: `run.ripple` moves the board and his knees take it up.

After any change to the land, the park or the physics, run `node tools/riders.mjs`. It rides every line, says how far each one got, and writes `public/world/riders.bin`.
