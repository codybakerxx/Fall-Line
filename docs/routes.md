# Lines down Langeggen

Every formation here is invented. There is always a clear way round, and most of the fun is choosing your own line. The ridge runs down on your left, the gully with the stream on your right, and the slope opens out into forest, then farms, then the fjord.

## Arches

Thirteen formations can be flown through. The game shows a message when you make one and counts each arch once per run. Distances are measured on the map from Storegg.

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

## A line that links six

Tuck off the cliff for speed and take 0 and 1 straight ahead. Drift left past the hut to 4, follow the ridge down to 5, come back right for 7, then cross the trail and aim for the Gate. Turn right over the last trees and open the parachute above the village. It takes about two minutes. An automatic pilot flies this line in the tests and for pictures, steering with the same stick a player has, so it is known to be possible. It is tidier than a person will be.

## Trails, lift and village

Two bike trails wind from the top of the lift to the middle station and a third carries on to the valley station, with 82 jumps between them and riders on the way down. The gondola has two sections. Its ropes, masts and cabins are solid, and so are buildings, parked cars, trees and rock. The probe sits around the pilot's torso, so a wingtip can brush something without a crash.

## Checks

`test/arches.test.js` flies the automatic pilot through every arch and then down the whole line to a safe landing. `test/world.test.js` and `test/resort.test.js` check that the slope keeps falling, that the ropes clear the ground and the trees, and that nothing is built on a trail.
