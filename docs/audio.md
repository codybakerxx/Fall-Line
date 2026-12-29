# Mountain sound

Tap **Sound** to start the title score or use any normal first interaction. Use the speaker on the title, the sound toggle in Pause or **U** on a keyboard to mute or restore sound. **Settings → Sound** saves the master volume, the 18 channel levels and their mute states in `fall-line.audio`. Both menus and gameplay share one audio context. Slide a channel to hear it at the chosen volume. The speaker lights up blue during the preview. The preview stops when you switch tabs, dismiss settings or leave the page.

During pause, the mountain stays silent and the rider stays still. Moving **Master** there previews the last selected sound that is still enabled, starting with Wind. From the title, **Master** adjusts the live menu mix. The score continues in place when you adjust Menu music. Other previews fade the menu out briefly so you can hear the effect on its own.

Previews reuse local recordings and game sounds. Each one represents a typical moment, such as footsteps in snow, a closing door or passing train wheels. In play, speed, location and distance still affect the final volume.

Each slider scales its channel from silence to the original mix at 100%. The master and channel sliders share the same volume curve. The speaker button mutes a channel and restores its last positive setting, even after a reload. Moving the slider away from zero also unmutes the channel. Existing on/off preferences carry over, with each previously enabled channel at 100%.

The original instrumental *First Light* and the ten short environmental and mechanical recordings were generated with OpenAI Sound and edited for Fall Line. They ship in `public/audio` and play locally alongside synthesized effects. No microphone, streaming service or audio server is involved. Loops decode on demand. On leaving the title the score fades and releases its long stereo buffer. The game can still synthesize time-critical effects if an MP3 is late.

## How it responds

- The wind picks up speed, altitude, descent, bank, tilt, tuck, ground clearance and rotation. The central low rush, two streams near the ears and fluttering sleeve edges move independently. Handle, pin, taut lines, cloth and a low inflation thump follow deployment. The wind softens and fabric slows as the canopy fills.
- A pass close to the tree crown stirs the nearest boughs. The softer pressure sound is separate from needles brushing the pilot. Calls follow nearby tree crowns, recede at night and stand out when gliding slowly. There are no simulated individual birds.
- Every foot contact uses animation timing. Running compresses the heel-to-toe interval and increases the weight. Terrain masks distinguish rock, gravel, grass, sand, snow and ice, with separate checks for trails, shallow water and floors. The base material map samples roughly 10 m patches, so small decorative details can differ from the sound. A board or skis change tone with edge pressure and snow conditions. Grinds have their own slider.
- Stream direction combines nearby sections of the actual water mesh. The high rush gives way to lower waterfall noise as you approach a drop. Ice, water and shelter soften the outside mix. A house door unlatches at the start of its swing and catches near the end of closing. Fire crackle sharpens near the hearth.
- The wheel sound tracks the closest car. Steam exhaust follows the driving wheels. The first double call sounds after about nine seconds in earshot, then every 135–190 seconds spent near the railway during play. Switch off **Steam whistle** to keep only the engine and wheels. The whistle timer pauses during replay.
- The listener follows the rider, with left and right based on the camera. A compressor and soft ceiling protect headroom when sources overlap. Pause or mute fades the master and cancels pending effects. Channels change independently.

## Checks

Run `node --test test/audio.test.js test/footing.test.js test/wild-sound.test.js`. For real Web Audio decoding, layout and offline output checks see [the listening route](playtest.md#listen-on-the-mountain). Device speakers, headphones and frame rate still need a hardware check.
