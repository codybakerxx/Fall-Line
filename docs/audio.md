# Flight audio

All sounds are synthesized locally with Web Audio. The game ships without sampled audio, does not use the microphone and needs no external audio service.

## How it responds

- A boot sounds each time an animated boot lands, at any speed. A soft heel contact, outsole flex and scattered grit vary in pitch, weight and timing. The jump adds the last push and the sound of the sleeves taking air.
- A low central wind layer and two independent side streams rise with airspeed. Bank and proximity to the ground affect the streams. Two high shelves soften the sustained hiss. The fabric edges flutter at different rates. Pulling the suit fully in reduces the flutter gain by 62% while the wind continues to rise.
- The stunt sweep uses the sine of the unwrapped roll and loop angles for stereo position and angular speed for intensity. It moves to the opposite ear on a mirrored roll. The sweep dies away when the pilot holds an inverted glide. The sweep also follows an open canopy through each flip. Replay uses the recorded pose.
- A landing is two boots and the sail sighing down. Each armful of canopy rustles to one side, then the bundle and the flap of the container.
- Falls and streams can be heard from where he is. `waterside` in `src/stream.js` gives two loudness values: a low roar that carries over a hundred metres from a high fall, and a brighter rush close to a bank. Both sink under the wind at speed and behind a closed door.
- On snow a boot crumps and creaks instead of scuffing. In the ice the wind drops by a quarter, two narrow hollow notes rise with airspeed, and now and then a drop falls and echoes.
- The parachute opens in stages. A splash muffles the mix while the pilot is submerged. A compressor and a soft output ceiling protect headroom when several impacts overlap. Mute and pause fade down the master and cancel pending effects.

## Checks

Run `node --test test/audio.test.js` to check the automation, fallbacks and source lifetimes. These tests record Web Audio calls and do not require an audio device.

During development, 24-second stereo renders used the actual graph in a separate offline Web Audio harness with `node-web-audio-api` 2.3.0. The stress sequence included walking, a jump, a bank, spins, 85 m/s wind, deployment, repeated impacts, submersion, pause, mute and resume. Each run used a fixed random seed.

| Render | Maximum sample peak |
| --- | ---: |
| Previous mixer at 48 kHz, 60 updates/s | +2.69 dBFS |
| Revised mixer at 48 kHz, 60 updates/s | −2.25 dBFS |
| Revised mixer at 44.1 kHz, 30 updates/s with mirrored spins | −2.32 dBFS |
| Revised mixer driven by the 120 Hz flight simulation, 48 kHz audio and 60 updates/s | −3.21 dBFS |

The simulation check included opposite barrel rolls, two half-turns, a sustained tornado dive and canopy deployment. The figures describe the tested runs and are sample peaks before device processing. They do not measure speaker quality or perceived loudness.

For an in-game check, start with the sound enabled, walk to the edge and jump. Compare a neutral glide and a dive, then roll in either direction and pause mid-roll. Resume, deploy and replay the run at half speed. Listen for the sweep following the pilot, the softer airflow as the canopy slows the descent, and silence while paused or muted.
