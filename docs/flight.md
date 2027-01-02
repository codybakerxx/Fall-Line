# Flight model

The game approximates a wingsuit as an unpowered point mass. All coefficients and timing values are gameplay choices. The simulation omits real weather, fabric pressure, human limits, equipment failures and site-specific effects. Never use it for real jumps, training or planning.

## Integration

Call `launch(speed)` with horizontal takeoff speed in metres per second. The jump starts at +3.5 m/s vertically. Advance `stepFlight(state, dt, controls)` in substeps of 1/60 second or less. The function mutates the state. Advance the world position with the **updated** horizontal speed and heading, then apply the updated vertical velocity. Position, wind, obstacles, touchdown and camera tracking belong to the world layer.

| Quantity | Convention |
| --- | --- |
| `turn` | −1 left to +1 right |
| `pitch` input | −1 dive to +1 pull up or brake |
| `tilt` input | −1 to 1: how far the pilot lies over to the left or right |
| `stunt` input | Hold with one of eight directions once either wing has inflated |
| `deploy` | A single true step latches canopy deployment |
| `speed`, `vy` | Horizontal speed and vertical velocity in m/s, up positive |
| `yaw`, `bank`, `pitch` | Radians, positive right turn, right wing down and nose up respectively |
| `roll`, `loop`, `spin`, `tumble` | Unwrapped roll and somersault angles and their angular velocities. `stuntRate` is the faster of the two |
| `rollTurn`, `loopTurn` | The turn in progress on each axis: where it began, which way, how fast, and the curve that ends it |
| `stunt`, `inverted` | Active maneuver name and persistent back-flight state |
| `tricks`, `chain`, `bestChain` | Whole turns so far, turns without a pause, and the longest such chain |
| `flight`, `spread`, `chute` | Prone pose, initial wing inflation and canopy inflation, each from 0 to 1 |
| `tuck` | Smoothed closure of the limbs and wing panels during a dive, 0 to 1 |

## Tuning

Neutral trim is 60 m/s with a glide ratio of 2.65. The stick has a small dead centre and a soft middle: half a push turns about a third as fast as a full one. A critically damped bank response takes 0.7 s to full lean in a fast dive and 1 s in a slow glide, and keeps angular velocity through a reversal. Full wingsuit deflection commands a 70.5° bank. The turn widens with speed: 37° a second at 60 m/s, 24° at 90 m/s, 44° at 38 m/s. Banking steepens the glide and costs speed. Pulling back partly offsets the sink during a turn. The last stride fades over 0.44 s and initial inflation finishes 1.3 s after push-off. Pulling the arms and legs in reduces the base drag term by up to 59% and available lift by up to 82%. The renderer, flight solver and replay share the same tuck.

Pitch commands a flight path angle. The normal acceleration needed to approach that angle is bounded by speed, wing area, bank, roll and input. A diminishing airspeed reserve changes a climb into a descent if back is held. Heading changes rotate the horizontal velocity. Drag is dissipative throughout. After choosing the next angle, the solver computes the airspeed that balances gravity with the vertical displacement of this step.

```text
a = gravity × dt × sin(next path angle)
v = max(0, old airspeed − drag acceleration × dt)
new airspeed = sqrt(v² + a²) − a
```

Consequently the squared speed divided by two plus gravitational potential per kilogram changes only by the drag loss. The solver cannot pump extra energy into the flight by cycling the brakes or alternating banks. Controller gains and forces are deliberately exaggerated for fast direction changes in a game.

## Canopy

Deployment latches on the first request. Inflation blends over 1.8 s and opening drag sheds excess airspeed. With hands up the canopy settles at 14 m/s forward and 5.6 m/s down. Held forward, the wing tips over until the flight path is 73° down and the speed passes 140 km/h after five seconds. A full pull then climbs about 40 m, a gentle one skims level for three seconds. From an ordinary glide the same pull only levels off and floats, which is the landing flare. Braking indefinitely ends in descent.

## Landing

`src/run.js` measures how fast the pilot meets the ground at right angles to it, whatever way it slopes. Below 6.9 m/s, under 18 m/s along the ground, not banked past 41° and not in a trick, he lands on his feet (`landed`). That includes a full glide without a flare. A sink under 3.4 m/s and less than 12 m/s along the ground counts as smooth. Anything else is a crash.

He runs off the speed while the canopy falls in front of him, hauls it in hand over hand and packs it. `run.touch` holds those three stages (`fall`, `pull`, `stow`), and `src/gait.js` and `src/canopy.js` both pose from it. The first footfall on the rings in `src/target.js` sets the score, and the flight ends there.

He runs that off whether or not he hit the target. On the target he first throws his arms up and hops (`glee`) while `src/cheer.js` lights the ring and throws paper. Then he packs, `touch.wait` keeps him there, and the points come up. **Walk around** in the results calls `run.explore()`. After a crash **Get up** calls `run.standUp()` at the nearest firm ground.

## Tilt

The glass tilt pad measures horizontal movement from the initial touch. It ignores 3 CSS pixels of movement at the centre, then maps travel linearly to full tilt at 36% of the pad width, normally bounded to 28–52 pixels. A start near the screen edge shortens the outward stroke to fit. Quick sideways swipes can finish between frames, so a brief impulse fades over at most 160 ms. Full deflection gives about 72° in the wingsuit or 26° under the open canopy. Both use a critically damped response. Heading, speed, sink, steering and flare stay independent. A stunt or canopy deployment brings the pilot back to level. Release a held trigger or key and press again after inflation. Touch controls reappear once the canopy is ready.

`bodyRoll` combines bank and lean for the pilot, collision checks, helmet camera and replay. Most of the bank fades at full wingsuit tilt to keep a turn from putting the pilot on his back. `test/tilt.test.js` checks both directions, canopy contact and playback.

## Stunts

Hold Shift, either bumper or **Stunt** and push a direction. The turn carries on for as long as the direction is held, then eases out on the next whole turn, so a flick is one roll and holding on is two, three or more without a stop. Moving to another direction starts that trick while the first one finishes, because the two axes turn independently. Holding a sprint through launch still means dive, and a direction held through deployment does not start a trick until it changes.

| Direction | Wingsuit | Open canopy |
| --- | --- | --- |
| Left or right | Barrel rolls | Canopy rolls |
| Straight back | Half roll onto his back, and again to recover. Controls are reversed meanwhile | Backflips |
| Forward | Front flips | Front flips |
| Forward corners | Tornado: a fast spiral dive to that side | Corkscrew: roll and flip together |
| Back corners | Backflips | Corkscrew |

Only straight back leaves him upside down. It takes one push per half roll, and however long another stunt is held, it ends the right way up.

Turns run at 7 to 9 radians a second in the suit and 4 to 5.4 under canopy. Both angles are unwrapped, and cubic Hermite curves take over the turning speed he has. Rolling on edge and going head over heels cost lift and speed. Whole turns within 0.8 seconds of one another count as one chain, and the longest chain is kept with the other records. These canopy acrobatics are fictional. The [motion study](motion-study.md) explains the visual references. The canopy and pilot share an attitude and the wing deforms with inputs. There is no line-tension, collapse or entanglement simulation.

## Jumping, flipping and rolling on foot

`src/run.js` has two more modes on foot. `hop` is a jump: 6.1 m/s up under a pull of 13 m/s², which is about 1.4 m high and just under a second long. One tap in the air is a whole flip in the direction of the stick, timed to finish before the ground. A flip that the ground cuts short becomes the belly flop. `tumble` is a roll that keeps his running speed. A long drop turns a landing into a roll by itself.

The big button runs through them in order: jump, flip, dive. A jump off an edge pushes off as hard as a launch does, and it turns into a flight by itself once there is nothing below. A flip in progress carries on into the flight through `carry` in `src/flight.js`, and the replay starts there.

## Measurements

These are repeatable game traces at 120 Hz. Each comparison starts after 60 s of open-air glide. Gain is measured from the low point of the pull-up, so it excludes the height lost during the dive and the bottom of the recovery arc.

| Input | Observed result |
| --- | --- |
| Neutral | 216 km/h, previously 158 km/h |
| Turn for 3 s | 151.8° heading change, previously 64.8°. Airspeed falls to 55.9 m/s. |
| Dive for 4 s | 83.6 m/s (301 km/h), previously 57.8 m/s (208 km/h) |
| Pull back after that dive | 92.7 m regained at the peak after first descending another 69.1 m. Holding the input eventually settles at 8.2 m/s down. |
| Pull back and bank fully for 4 s after that dive | 50.5 m regained, 190.8° of turn and still climbing at 12.6 m/s |
| Deploy and settle for 6 s, then flare | 4.5 m regained |
| Deploy and settle for 6 s, dive for 5 s and flare | 27.8 m regained after first descending another 8.3 m |

## Reference trace

From `launch(8)`, no controls or collisions, at 120 Hz. Distances and heights are relative to push-off.

| Time (s) | Distance (m) | Height (m) | Horizontal (m/s) | Vertical (m/s) |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 8.0 | −1.4 | 8.0 | −6.2 |
| 4 | 38.5 | −59.3 | 14.7 | −30.7 |
| 7 | 113.1 | −168.2 | 36.8 | −37.6 |
| 10 | 255.5 | −258.8 | 54.5 | −21.7 |
| 14 | 475.9 | −342.5 | 55.4 | −20.9 |
| 20 | 809.5 | −468.4 | 55.8 | −21.0 |
| 30 | 1368.7 | −679.4 | 56.0 | −21.1 |
| 60 | 3051.9 | −1314.6 | 56.1 | −21.2 |

Run `node --test test/flight.test.js test/dynamics.test.js test/swoop.test.js` to check stability, energy, stunt timing, rearming, climbing turns and replay. The full `npm test` suite adds 12 neutral landings across all presets, three steered passes through the openings and the impact tests.
