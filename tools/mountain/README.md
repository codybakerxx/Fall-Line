# Building Langeggen

The mountain is baked once on a computer and shipped as files in `public/world/`. The game never runs these scripts. Run them from the repository root, in this order, when you change the shape, the ground, the trees or the rock.

| Step | Command | Makes |
| --- | --- | --- |
| Plan | edit `layout.py` | Ridge, flying line, trails, lift, arches and pads, shared by every step |
| Shape | `python3 tools/mountain/shape.py` | Height of the ground, with streams, cliffs, ledges and dips |
| Horizon | `python3 tools/mountain/far.py` | The ranges out to 25 km |
| Ground | `python3 tools/mountain/paint.py` | Ground photograph, cover, forest density, sun and sky light |
| Rock | `python3 tools/mountain/stone.py -- sculpt`, then `-- pack` | Arches, spires, bluffs and boulders, and where they stand |
| Places | `python3 tools/mountain/places.py` | Lift, trails with jumps, houses, stream |
| Lift | `node tools/mountain/lift.mjs`, after Plants and Pack | Places the gondola's towers so that cabins clear the ground and the trees |
| Plants | `python3 tools/mountain/plants.py` | 306,000 trees and 7,800 boulders |
| Red Rim | `python3 tools/mountain/redrock.py all`, then Rock `-- pack`, then `redrock.py clear` | Turns the east side into the steep red country: one long fall, four canyons cut into it, creeks where rain would gather, then ground, light, trees and rivers. `clear` fells the trees in front of the rocks he can fly through. Changes nothing west of `redland()` |
| North Icefall | `python3 tools/mountain/winter.py base`, `winter.py all`, `ice.py`, then Rock `-- pack`, then `redrock.py clear` | Turns the west side into the winter country: glacier, gorges, ski runs, then snow, light and trees. `ice.py` carves the tunnels and crevasses out of the glacier and writes `ice.bin`. Changes nothing east of `frostland()`. The runs, powder fields, park, lifts and level ground are lists in `layout.py`: `pistes`, `powder`, `PARK`, `lifts`, `yards`. Run `node tools/riders.mjs` at the end |
| Fourteeners | `for s in base shape join paint stones plant places; do python3 tools/mountain/highland.py $s; done; python3 tools/mountain/blocks.py` | The high Rockies in the south, after everything else. `base` keeps a copy of what is there and runs once. `shape` makes peaks, cirques and lakes (`ledges` cuts the staircase of beds into the summits, with couloirs through it) and then runs `water`, which can be run again by itself: rivers in steps (`stairs`), rills in every deep gully, the railway, the swing bridges (`spans`) and the trails, `join` fits it to the crest and the far ranges, `paint` the ground, snow and light, `stones` the rocks (`blocks.py` then adds the angular boulders `g0` to `g5`), `plant` the trees and boulders, also those in the rivers, `places` the lists the game reads. Changes nothing where `highland()` is 0. Its plan is in `layout.py`: `summits`, `vales`, `LAKES`, `HOLES`, `TEETH`, `paths_high`, `PADS`, `CLEAR`, and `CREEKS`, `NARROW`, `RAIL` and `TRESTLE` in `highland.py`. After a new `water` fly the runs again (`node --test test/checkpoints.test.js`), because the holes in the rock move with the land. About four minutes with Pack |
| Pack | `python3 tools/mountain/pack.py` | Writes the maps above into `public/world/` |
| Houses | `node tools/mountain/homes.mjs --write` | Moves houses off ground too steep to walk up to |
| Surfaces | `python3 tools/mountain/textures.py` | Close-up textures and the sky |
| Trees | `python3 tools/mountain/branches.py`, then `foliage.py -- boughs`, `-- trees`, `-- light` and `-- pack`. Aspens: `aspen.py` first, it draws their leaves and bark | Tree photographs from 64 directions and the close models |

Shape to Pack takes about five minutes on two CPU cores. The trees take about an hour and only need rebuilding when a species changes.

You need Python 3 with `numpy scipy numba opencv-python scikit-image fast-simplification OpenEXR bpy`. Working files go to `/tmp/mt` and `/tmp/fr`.

The scans come from [Poly Haven](https://polyhaven.com) and are all CC0. Download them as glTF or JPG into `/tmp/as/a/<name>/<1k or 2k>/`:

- Trees: `fir_sapling_medium`, `pine_sapling_medium`, `tree_small_02`, `fir_tree_01`
- Boulders: `rock_moss_set_01`, `boulder_01`, `namaqualand_boulder_04`
- Surfaces: `marble_cliff_01`, `rock_face_03`, `forrest_ground_01`, `aerial_grass_rock`, `river_small_rocks`, `forrest_ground_03`, `brown_mud_rocks_01`, `snow_02`, `weathered_planks`, `weathered_plank_siding`, `roof_slates_03`, `old_stone_wall`
- Sky: `kloofendal_48d_partly_cloudy_puresky`
