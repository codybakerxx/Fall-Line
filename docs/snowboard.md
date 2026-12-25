# The ski resort and the snowboard

The resort lies east of the glacier, from 1,890 m down to the frozen bay. Two chairlifts lead up it with the lodge halfway, at 1,018 m.

## Riding

There are no trick buttons. The stick is his body, the jump button is his knees, and what comes of it is speed, timing and the shape of the snow.

| What | PC | Gamepad | Touch |
| --- | --- | --- | --- |
| Strap in on any snow, step off when he stands | B, or E | X, B | The button above Grab |
| Carve, spin in the air, turn across a rail | A / D | Left stick sideways | Stick sideways |
| Tuck, push along on the level, front flip in the air | W | Stick up | Stick up |
| Brake, backflip in the air | S | Stick down | Stick down |
| Bend the knees, let go to pop | Hold Space | Hold A | Hold Jump |
| Grab | Hold Shift | Hold LB | Hold Grab |
| Open the wings with 14 m of air below | X | RT | Wings |

- Lean while you hold the jump and he leaves the ground already spinning.
- A turn ends when you let go of the stick. Half a push is half a turn.
- Only what you push after leaving the snow makes a trick. A stick still held from the last carve does not.
- Letting go up to a sixth of a second after the lip still counts.
- With the stick in the middle he looks for the landing by himself. The board has to come down roughly along the way he goes, and the right way up.
- Snow that nobody has groomed swallows the board, slows it and forgives a hard landing.
- After a fall he gets up where he lies.
- Tricks that follow within 0.4 seconds count as one, and are worth more together. The best one is remembered.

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

| File | What it knows |
| --- | --- |
| `src/board.js` | The physics: edges, slip, drag, loose snow, take-off, spin, landing, rails. Draws nothing |
| `src/park.js` | The shape of every table, pipe, box and rail. `over(x, z)` is the snow piled on the ground there, `rail()` finds a bar |
| `src/parkview.js`, `src/piste.js` | How the park looks, and signs, snow guns and groomers beside the runs |
| `src/stance.js`, `src/kit.js` | How he stands, the board under him, the track and the spray |
| `src/tracks.js` | Tracks as ribbons that only shade the snow under them, and powder in the air |
| `src/riders.js`, `tools/riders.mjs` | The other riders. They were ridden once with the same physics and are played back |
| `src/slopes.js` | Lifts, riders, falling snow |
| `src/lodge.js` | Plan, shell and rooms of the lodge, on the same system as the houses |
| `src/run.js` | The modes `board` and `chair` |

`world.height` has little waves in it that the survey cannot hold. The board rides on `world.base`, without them, and the picture puts them back: `run.ripple` moves the board and his knees take it up.

After any change to the land, the park or the physics, run `node tools/riders.mjs`. It rides every line, says how far each one got, and writes `public/world/riders.bin`.
