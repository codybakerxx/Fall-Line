# The pilot

Everything the pilot wears is generated here. Nothing is downloaded, and there is no Blender file.

| File | What it does |
| --- | --- |
| `sculpt.c` | The shape and the paint, as one distance field: body, suit seams and folds, harness, container, gloves, shoes, helmet |
| `build.py` | Meshes the sculpt, weights it to the joints, unwraps it and bakes the textures. Writes `public/pilot.glb`, `public/pilot-hi.glb` and `public/pilot/suit*.webp` |
| `snow.h` | What he wears on skis and on the board: jacket, trousers, boots, gloves, rucksack, ski helmet. Included by `sculpt.c`; `build.py --snow` writes `public/rider.glb`, `public/rider-hi.glb` and `public/pilot/snow*.webp` |
| `print.py` | Prints the wings and the canopy from the mountain's own contour lines. Writes `public/pilot/{wings,canopy}*.webp` |
| `flat.mjs` | Used by `print.py`: lays the wings out flat and reads the mountain's heights |

```sh
pip install numpy scipy scikit-image fast-simplification xatlas pillow opencv-python
python3 tools/pilot/build.py           # about five minutes; needs gcc
python3 tools/pilot/build.py --snow    # the snow gear, about three minutes
python3 tools/pilot/build.py --quick   # rough version in twenty seconds
python3 tools/pilot/print.py           # after build.py, if the arms or legs moved
```

- **Joints.** `JOINTS` in `build.py` lists the fifteen joints and the container. `SH`, `HIP` and `HEAD` in `sculpt.c`, `HIP` in `src/gait.js` and `test/pilot-rig.test.js` must agree with it.
- **Pose.** The sculpt stands with its arms 42° and legs 7° out. That is half way between hanging down and flying, so neither stretches the skin much.
- **Colours.** `ice` in `sculpt.c` is linear, `ICE` in `print.py` is sRGB. They are the same light blue.
- **The name** is on the chest, the container, the leg wing and the underside of the canopy. `lettering()` in `build.py` draws all four.
