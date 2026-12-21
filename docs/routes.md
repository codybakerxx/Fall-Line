# Three lines through the crags

All ten formations are original, fictional features. Each exit still has an open path straight ahead. To try a harder line, walk to the lip, jump and release forward as you leave the ground. Aim with small taps and use an opposite tap to stop turning. Keep the camera behind the pilot for the first pass.

## Eagle Rock

Keep **Kestrel wall** on your right. Look for the two sea stacks beyond it. The smaller spire leans away from the taller stack. Bank left toward the blue gap between them and level your wings before the opening. Cross **Split skerry** well above the green saddle. Bank back right as you leave the slot, then aim down the channel to the left of **Sunken horn**. A deeper dive brings its low shelf into play.

## Birch Ridge

Stay left of **Birch prow**. Look through **The keyhole** in the left wall for daylight and the fjord beyond. Aim just above the middle of the opening. On exit, turn right toward the open valley, then straighten before the projecting shoulder of **Railway cut**. The viaduct is next. Cross under the middle span and head for the clearing.

## The Needle

Pass **Hanging slab** on your left. **The narrows** first closes in from the right, then from the left. Clear that second shoulder before banking left toward **High portal**. Fly above the spruce on its sill. Turn right after the opening and leave **Forked spur** on your left as you rejoin the landing approach.

## Repeatable game checks

The following samples are from an ordinary walking exit with digital controls at 120 simulation steps per second. Times are seconds from takeoff. Each column gives the start of one short steering tap. Add a brief pull-up during the first right tap *after* the opening. The timings are a way to reproduce the routes in the game.

| Exit | Left | Right | Through gap | Right | Left | Tap duration |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Eagle Rock | 16 | 22 | 28.2 | 30 | 36 | 0.28 s |
| Birch Ridge | 9 | 15 | 20.0 | 21.5 | 27.5 | 0.28 s |
| The Needle | 21 | 26 | 28.7 | 31 | 36 | 0.375 s |

The automated runs in [outcrops.test.js](../test/outcrops.test.js) pass through each gap using steering inputs, then land within 35 metres of the target. The same tests cast rays against both sides of the openings, check the sill and roof heights, verify that the rock meshes close at both levels of detail and run a high-speed impact against the sea stack.

The mountain material covers the overhangs, including the scanned cliff surfaces on High and Ultra. Each formation uses one draw call with two indexed detail levels. The full mesh stays active for contact and clearance queries. On impact the ragdoll receives a local patch of the same triangles. The flight probe uses a 64 cm radius around the torso, so a grazing wingtip alone may clear the rock.
