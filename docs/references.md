# Art and motion references

The map is an original composite. Its names, village, lift, trails, flight paths and distances belong to this game. The links below document visual research. The research images and supplied footage are excluded. The game uses separate [CC0 sky and material assets](../public/licenses/Poly-Haven.txt).

## Snowpark motion

The 44-second Superpipe recording is the reference for the chase view. Around 6 seconds the rider clears the right wall with the next several hits still visible. At 11.5 seconds the view stays aimed down the course as the board comes down the opposite wall. At 22 and 27 seconds the rider crosses to successive walls. In Fall Line the camera follows the direction of travel through a trick. The assisted line steers through the transition while the rider controls the trick above the lip.

The outside references below were available as tutorials, stills or video descriptions. The angle and timing numbers in the game come from playtesting.

| Reference | What to check |
| --- | --- |
| [Snowboard Addiction, backside cork 540](https://snowboardaddiction.com/en-ca/blogs/training-education/how-to-backside-cork-540) | Look for the initiating shoulder to drop, for the board to sweep behind the hips and for the head to turn into the landing. |
| [Whitelines, slow motion backside cork](https://whitelines.com/snowboarding-advice/trick-tips/kicker/slo-mo-trick-tips-backside-corked-540.html) | Compare the tucked silhouette at the apex to the extension on approach to the snow. |
| [Fischer Alpine, ski cork 720](https://www.youtube.com/watch?v=TQe17zXYPNo) and [Ski Addiction, flat 360](https://skiaddiction.com/en-ca/blogs/training-education/how-to-flat-360) | Vary the angle between sideways and forward. Keep both boots on the skis and watch the changing tilt of the rotation. |

Use the same takeoff to compare a small stick movement to a large one. Test a change of speed and angle partway through the jump. Check both directions on skis and a board, including grabs and a quick input between display frames. See [the riding controls](snowboard.md#stick-control).

## Player-provided flight recording

The 71-second reference established the scale of the pilot in frame, the deep blue wingsuit and the alternation between open views and close passes.

| Approximate section | Visual observation | Game decision |
| --- | --- | --- |
| 0–12 s | Chase view and steel structures | The camera follows the pilot from behind with limited roll. The gondola gives a sense of speed and scale. |
| 12–27 s | Tree tops and narrow walls | The forest, the gully and the arches provide close references for speed. |
| 35–49 s | Rail traffic, bright snow and darker rock | Cabins, riders and boats move. High peaks catch snow across the fjord. |
| 60–70 s | Low, warm light and a clear suit silhouette | Warm directional light contrasts with blue fabric and the cooler shaded faces. |

## Turns on snow

The supplied gameplay clip framed the rider low enough to read the slope past the shoulders. Around 3.5–5.5 seconds the camera held the horizon as the rider crossed from one edge to the other. For the follow view, keep the boots near two thirds of the way down a tall screen and move across the rider more slowly than the board rolls. Carry the angle of the slope over a jump.

In the two real riding clips, the outside leg lengthens under load, the upper body starts to face the next turn before the skis come round and the arms balance the board through the change of edge. A light plume follows the tail and thickens when the edge slides sideways. These were motion and framing references. The source videos stay private.

## Norway photo study

- [Kjerag, Fjord Norway](https://www.fjordnorway.com/en/attractions/kjerag) informed the sense of scale between the plateau, steep face and water.
- [SBK BASE in Lysebotn, Fjord Norway](https://www.fjordnorway.com/en/see-and-do/sbk-base-in-lysebotn) and [Visit Norway](https://www.visitnorway.com/listings/sbk-base-in-lysebotn/501781/) informed the relationship of the settlement to the fjord and the small scale of a jumper on a ledge.
- [Heli Boogie gallery image, Base Access](https://www.baseaccess.org/event-details/heli-boogie) shows contrasting suit colors against cliff rock and distant water.
- [Kjerag wingsuit photograph, db-uk](https://www.flickr.com/photos/db-uk/2625191581) informed the scale and angle of the starting view.
- [BASE jumping landing photo, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:BASE_jumping_Landing.jpg) informed canopy scale relative to the shore and forest.
- [Jokke’s adventure on the Troll Wall, Red Bull TV](https://www.redbull.com/nz-en/episodes/jokkes-adventure-on-the-troll-wall-jokkes-adventures-s01-e01) and [Goksøyra POV](https://www.redbull.com/int-en/videos/red-bull-skydive-team-pov-goksoyra) supplied additional image references for cliffs and the first-person view.
- [Haakon Lundkvist’s Romsdalen photo essay](https://www.haakonlundkvist.com/kommersiell-og-trykksaker/kongetur-med-tom-erik-heimen) informed the layered ridges and low-angle mountain light.
- [Romsdalshorn photo coverage, Fri Flyt](https://www.friflyt.no/skiprofiler/kilian-jornet/hvem-er-raskest-av-en-basehopper-og-kilian-jornet-paa-romsdalshorn) informed the relationship between the suit silhouette and rock walls.
- [National Geographic’s Fly gallery](https://www.detpress.com/natgeo/shows/fly/photos/) supplied additional equipment and posture references from several locations.

## Colorado photo study

Photographs of the Maroon Bells, American Basin, Ice Lake Basin, Capitol Peak, the Crystal Mill and the trails between them, on Wikimedia Commons and the sites of the US Forest Service, informed the Fourteeners: level red beds with thin lines of snow, grey palisades cut by gullies, turquoise lakes with a pale shelf, aspens with a picket fence of trunks, single-track trails, and drifts of columbine, paintbrush and sunflowers. Peaks, lakes, trails and buildings in the game are invented and carry invented names.

## Software

Three.js and its glTF loader render the game. [Rapier](https://github.com/dimforge/rapier) handles rigid-body contacts through `@dimforge/rapier3d-compat`, which includes WebAssembly. The [Apache 2.0 license](../public/licenses/Rapier-Apache-2.0.txt) ships with the game. Blender builds the pilot, the rock and the trees. The Fresnel function in `src/fresnel.glsl` comes from the MIT-licensed [shader-skills](https://github.com/gokayfem/shader-skills) library. Manrope and Barlow Condensed are self-hosted through Fontsource. Their notices and the Three.js and shader library notices ship in `public/licenses/`.

## Close study of the supplied recording

At 21.9 seconds the camera holds the dark pack and blue cells in focus between shaded rock walls. The bank near 25.5 seconds informed the quicker roll response. The reflected snow and ridge contrast at 38 and 46 seconds informed the snow exposure. The steep turn near 70 seconds informed the distinction between the camera horizon and the pilot's attitude. Flight follows one continuous simulation across push-off, banking, tricks and canopy inflation. The recording has edited transitions and contains no numerical aerodynamic data.
