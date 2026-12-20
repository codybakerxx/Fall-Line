# Flight model

The game approximates a wingsuit as an unpowered point mass. All coefficients and timing values are gameplay choices. The simulation omits real weather, fabric pressure, human limits, equipment failures and site-specific effects. Never use it for real jumps, training or planning.

## Integration

Call `launch(speed)` with horizontal takeoff speed in metres per second. The jump starts at +3.5 m/s vertically. Advance `stepFlight(state, dt, controls)` in substeps of 1/60 second or less. The function mutates the state. Advance the world position with the **updated** horizontal speed and heading, then apply the updated vertical velocity. Position, wind, obstacles, touchdown and camera tracking belong to the world layer.

| Quantity | Convention |
| --- | --- |
| `turn` | −1 left to +1 right |
| `pitch` input | −1 dive to +1 pull up or brake |
| `deploy` | A single true step latches canopy deployment |
| `speed`, `vy` | Horizontal speed and vertical velocity in m/s, up positive |
| `yaw`, `bank`, `pitch` | Radians, positive right turn, right wing down and nose up respectively |
| `flight`, `spread`, `chute` | Prone pose, wing extension and canopy inflation, each from 0 to 1 |

## Tuning

The neutral design point is 44 m/s total speed and a glide ratio of 2.65. Lift and drag scale with airspeed squared. Their coefficients balance the components of gravity perpendicular and parallel to that reference descent. Lift acts perpendicular to the velocity, drag opposes it, and bank rotates the lift vector, spending some vertical support to turn. Pulling up increases both lift and drag, so an early or sustained pull sacrifices speed. After a dive, the same input can briefly convert speed into altitude.

The pilot eases into the flight pose over the first second. Wing area reaches full extension at 1.3 seconds. The visual pitch tracks the velocity angle plus body incidence. Under canopy, a separate damped model targets 10 m/s horizontal and 4 m/s down. Flare effectiveness depends on remaining excess forward speed. The canopy blends in over 1.8 seconds, with deceleration limited during inflation.

## Reference trace

Measured from `launch(8)` with zero input, no collisions and 60 Hz integration. Distance and height are relative to the takeoff point. This synthetic trace helps check that the playable map clears its launch walls.

| Time (s) | Distance (m) | Height (m) | Horizontal (m/s) | Vertical (m/s) |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 8.0 | −1.5 | 7.96 | −6.22 |
| 2 | 16.1 | −12.3 | 8.48 | −15.25 |
| 4 | 36.9 | −58.8 | 13.24 | −30.17 |
| 7 | 100.0 | −167.1 | 30.02 | −38.66 |
| 10 | 215.6 | −272.4 | 45.31 | −29.52 |
| 15 | 455.2 | −366.5 | 46.54 | −10.94 |
| 30 | 1066.6 | −572.0 | 41.25 | −17.03 |
| 60 | 2304.9 | −1038.9 | 41.18 | −15.49 |

Run `node --test test/flight.test.js` to check launch, trim, dive recovery, mirrored banking, canopy controls, energy loss and 60/120 Hz convergence.
