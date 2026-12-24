# Lines down Langeggen

Every formation here is invented. There is always a clear way round, and most of the fun is choosing your own line. The ridge runs down on your left, the gully with the stream on your right, and the slope opens out into forest, then farms, then the fjord.

## Arches

Twenty formations can be flown through, thirteen of them on this side. The game shows a message when you make one and counts each arch once per run. Distances are measured on the map from Storegg.

| Arch | About how far down | Notes |
| --- | ---: | --- |
| 0 Great arch | 680 m | Straight ahead of the launch, the widest one |
| 1 Needle's eye | 960 m | Small. Line up early |
| 2 Arch | 1,150 m | Just left of the eye |
| 3 Needle's eye | 1,520 m | High on the left, below the hut |
| 4 Arch | 1,780 m | Under the ridge |
| 5 Twin arch | 2,450 m | Two holes side by side. Either one counts |
| 6 Needle's eye | 2,780 m | Tall and narrow |
| 7 Arch | 3,110 m | In the clearing above the forest |
| 8 Rock bridge | 2,770 m | Low bridge over the side of the gully |
| 9 Rock bridge | 3,400 m | Further down the gully |
| 10 The Gate | 3,680 m | At the edge of the last clearing |
| 11 Ridge window | 2,140 m | Through the ridge itself, far left |
| 12 Great arch | 2,550 m | Below the ridge window, on the far side |

Seven more stand in the red country. Their distances are from Red Rim.

| Arch | About how far down | Notes |
| --- | ---: | --- |
| 13 Rock window | 1,450 m | On the bench east of the canyon |
| 14 Slender arch | 2,050 m | On the rim of the canyon |
| 15 Rock window | 3,800 m | Out on the flats |
| 16 Slender arch | 3,050 m | At the foot of the first butte |
| 17 Rock window | 2,450 m | The river runs through it |
| 18 Rock bridge | 1,950 m | Spans the narrows, 60 m over the water |
| 19 Rock bridge | 4,100 m | Further down the canyon |

## A line that links six

Tuck off the cliff for speed and take 0 and 1 straight ahead. Drift left past the hut to 4, follow the ridge down to 5, come back right for 7, then cross the trail and aim for the Gate. Turn right over the last trees and open the parachute above the village. It takes about two minutes. An automatic pilot flies this line in the tests and for pictures, steering with the same stick a player has, so it is known to be possible. It is tidier than a person will be.

## Checkpoint runs

`src/checkpoints.js` lists the courses. A ring in a hole measures the opening and hangs in the middle of it, so it follows the rock if a formation moves. A ring in the open is given a place, a height, a heading and a radius.

| Run | Rings |
| --- | --- |
| Ridge line | Arches 0, 1, 4, 5, 7 and 10 |
| Red Rim | Under the rim, past the Choir, into the canyon, over bridge 18 and the falls. Ends on the river bar |
| The gorge | Arches 0 and 1, a bend in the stream, bridges 8 and 9, the slot below them and the edge of the fall |

A ring is worth 100 points and up to 50 more for the middle. The landing target adds its own points, and a run without a miss adds 200. A ring he has flown past is lost and the marker moves on. A later ring still counts. `test/checkpoints.test.js` flies both runs clean with the automatic pilot.

## Trails, lift and village

Two bike trails wind from the top of the lift to the middle station and a third carries on to the valley station, with 82 jumps between them and riders on the way down. The gondola has two sections. Its ropes, masts and cabins are solid, and so are buildings, parked cars, trees and rock. The probe sits around the pilot's torso, so a wingtip can brush something without a crash.

## Checks

`test/arches.test.js` flies the automatic pilot through every arch and then down the whole line to a safe landing. `test/world.test.js` and `test/resort.test.js` check that the slope keeps falling, that the ropes clear the ground and the trees, and that nothing is built on a trail.
