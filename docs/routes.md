# Lines down Langeggen

Every formation here is invented. There is always a clear way round, and most of the fun is choosing your own line. The ridge runs down on your left, the gully with the stream on your right, and the slope opens out into forest, then farms, then the fjord.

## Arches

137 formations can be flown through, thirteen of them on this side. The game shows a message when you make one and counts each arch once per run. Distances are measured on the map from Storegg.

| Arch | About how far down | Notes |
| --- | ---: | --- |
| 0 Great arch | 680 m | Straight ahead of the launch, the widest one |
| 1 Needle's eye | 960 m | Small. Line up early |
| 2 Arch | 1,150 m | Just left of the eye |
| 3 Needle's eye | 1,520 m | On the left, below the hut. The floor of the hole slopes, so go through high |
| 4 Arch | 1,780 m | Under the ridge |
| 5 Twin arch | 2,450 m | Two holes side by side. Either one counts |
| 6 Needle's eye | 2,780 m | Tall and narrow |
| 7 Arch | 3,110 m | In the clearing above the forest |
| 8 Rock bridge | 2,770 m | Low bridge over the side of the gully |
| 9 Rock bridge | 3,400 m | Further down the gully |
| 10 The Gate | 3,680 m | At the edge of the last clearing |
| 11 Ridge window | 2,140 m | Through the ridge itself, far left |
| 12 Great arch | 2,550 m | Below the ridge window, on the far side |

## Red Rim

The red country has 59, numbered from 13. Every one has room for a straight dive in and a way out below, and the trees in front of them are felled. They come in all sizes: a needle's eye is 12 to 16 m across, the largest rainbow arch about 70 m.

| Arches | Where | Notes |
| --- | --- | --- |
| 13 to 20 | The Narrows, the main canyon | Rainbow, bridge, window, keyhole, bridge, honeycomb, rainbow, tunnel, in that order down the river |
| 21 to 25 | Fern canyon | The tightest: keyhole, bridge, window, a small rainbow, tunnel |
| 26 to 32 | The Slot | Three bridges, two keyholes, a window and a tunnel |
| 33 to 39 | Blue Fork | Wide: two rainbows, two honeycombs, a bridge, a window and a tunnel |
| 40 to 68 | On the open slopes between them | Eyes high up in the needles, slender arches, windows in the fins |
| 69 to 71 | In the fjord off the beach | Sea arches |

A tunnel falls with the slope, so dive into it at about the angle it lies. `tools/mountain/layout.py` lists them all; `stone.py` moves each to the best spot nearby.

## North Icefall

The winter side has 53, numbered from 72, and the tunnels in the glacier.

| Arches | Where | Notes |
| --- | --- | --- |
| 72 to 79 | Frost gorge | Three rock bridges, two ice arches, an ice ring, a great arch and a keyhole |
| 80 to 85 | The creek in the forest and the melt below the glacier | Smaller, between trees |
| 86 to 94 | The giants of the glacier | Ice cathedrals 86, 91 and 93, frozen waves 87, 88 and 92, ice lattices 89, 90 and 94. 86 stands above the mouth of the tunnel |
| 95 to 102 | On the glacier | Ice arches and ice rings |
| 103 to 115 | Rock on the west side | Gates, keyholes, needle's eyes, a honeycomb |
| 116 to 121 | East of the forest and by the bay | Four in rock, two in ice |
| 122 to 124 | The snow field under Fir ridge, above the ski resort | A cathedral, a frozen wave and an ice arch, one behind the other |

A frozen wave is open on one side. Fly in under the lip and follow the barrel down the slope. The rings count on the giants' numbers, so new ones go at the end of the list (`field_ice` in `layout.py`).

The land between them is made in `winter.py`: `spine` raises the rock ridges listed as `ribs`, `hills` sets the snow hills in staggered rows and keeps them off the runs, the crevasses and the ways into the ice. The fall of the whole side is `winter_fall`.

### Under the glacier

The mouth is at x −3888, z 265, below arch 86. The names are the ones in `tools/mountain/layout.py`.

- **Throat** (600 m) leads down to the first fork.
- **West** then **long**, or **east** then **cross**: both ways meet again in the blue hall. East has a side door, **spill**, out through the upper icefall.
- **Trunk** leads on to the second fork. **Left** comes out through the lower icefall, above arch 92.
- **Right** goes on to the last fork: **side** is a short way out, **tail** runs a kilometre further to the front of the glacier and the gorge below it.

They are 34 to 60 m wide and 27 to 38 m high. Ice columns stand in the wide places. Round shafts and crevasses let the day in from above. Every tunnel falls with the glacier, steeper than he glides, so keep the nose down. On the straights he passes 300 km/h.

Long crevasses run beside the tunnels at the surface, 45 to 66 m deep, with snow bridges over them. The short ones lie across the glacier, most of them where it breaks over a step.

## Fourteeners

The high Rockies have twelve, numbered from 125. The first six lie one below the other down the main valley.

| Arch | Where | Notes |
| --- | --- | --- |
| 125 Rock window | On the ridge below Sapphire Lake | Open sky behind it |
| 126 The Gate | Where the valley steps down to Spruce Lake | Between the creek and the slope |
| 127 Arch | In the gorge | The trees in front are felled |
| 128 Keyhole | Lower in the gorge | Tall and narrow |
| 129 Great arch | In the aspens | The widest one |
| 130 Needle's eye | Above the mill | Leads out over Mirror Lake |
| 131 Twin arch, 132 Eye in the needle | Silver Basin and the ridge above it | The needle is 150 m tall |
| 133 Slender arch, 134 Rainbow arch | Below the Knife Edge | In the flower meadows |
| 135 Arch, 136 Rock window | Behind the Shield | Small |

`highland.py stones` moves each one from the place in `HOLES` (`layout.py`) to the best spot nearby: room to dive in, a way out below, and firm ground under both feet.

## A line that links seven

Tuck off the cliff for speed and take 0 and 1 straight ahead. Drift left to 3, the small eye on the slope, then past the hut to 4, follow the ridge down to 5, come back right for 7, then dip under the horn of the rock beside the barn, cross the trail and aim for the Gate. Turn right over the last trees and open the parachute above the village. It takes about two minutes. An automatic pilot flies this line in the tests and for pictures, steering with the same stick a player has, so it is known to be possible. It is tidier than a person will be.

## Checkpoint runs

`src/checkpoints.js` lists the courses. A ring in a hole measures the opening and hangs in the middle of it, so it follows the rock if a formation moves. A ring in the open is given a place, a height, a heading and a radius, and `true` at the end if it hangs in a tunnel.

| Run | Rings |
| --- | --- |
| Ridge line | Arches 0, 1, 3, 4, 5 and 7, the gap under the horn beside the barn, then arch 10 |
| The Narrows | A ring under the rim, then rocks 13, 15, 16, 18, 19 and 20. Ends on the beach |
| Blue Fork | From the Needles: a ring past the towers, then rocks 34, 36, 37, 38 and 39. Ends on the beach |
| The blue tunnel | Cathedral 86, seven rings under the ice by way of east, cross, trunk, right and tail, then arch 85. Ends on the snow field |
| Icefall | A ring between the horns, wave 87, a ring past the comb, lattice 90, a ring in the narrow lane, cathedral 91, wave 92 and cathedral 93. Ends on the snow field |
| Monarch line | Off the red summit: a ring over Sapphire Lake, rocks 125 and 126, a ring over Spruce Lake, rocks 127, 128 and 129, a ring over the aspens and one by Mirror Lake. Ends on the meadow |
| Knife Edge | A ring over Columbine Basin, rainbow 134, then five rings high along the east side. Ends on the meadow |
| The gorge | Arches 0 and 1, a bend in the stream, bridges 8 and 9, the slot below them and the edge of the fall |

A ring is worth 100 points and up to 50 more for the middle. The landing target adds its own points, and a run without a miss adds 200. A ring he has flown past is lost and the marker moves on. A later ring still counts. `test/checkpoints.test.js` flies every run with the automatic pilot, three of the four without a miss.

## Trails, lift and village

Two bike trails wind from the top of the lift to the middle station and a third carries on to the valley station, with 82 jumps between them and riders on the way down. The gondola has two sections. Its ropes, masts and cabins are solid, and so are buildings, parked cars, trees and rock. The probe sits around the pilot's torso, so a wingtip can brush something without a crash.

## Checks

`test/arches.test.js` flies the automatic pilot through every arch and then down the whole line to a safe landing. `test/world.test.js` and `test/resort.test.js` check that the slope keeps falling, that the ropes clear the ground and the trees, and that nothing is built on a trail.
