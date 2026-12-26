# Working together on Fall Line

This is the Three.js wingsuit game. Start with [README.md](README.md), [the handoff](docs/handoff.md), which says where things stand and what is left, and [the architecture notes](docs/development.md). The Cloudflare deployment is described in [docs/cloudflare.md](docs/cloudflare.md).

- Start from current `main`. When collaborating, use a short branch such as `codex/flight` or `claude/terrain` for each independent change. Check open pull requests for work on the same files and preserve other contributors' edits.
- Keep the pilot's models and prints together with the scripts that make them ([tools/pilot](tools/pilot/README.md)). Check animation, collision and replay whenever flight state changes. Use [docs/playtest.md](docs/playtest.md) for device checks.
- Run `npm ci` in a fresh checkout, then `npm run check:cloudflare`. Report the checks run, any remaining limitations and the preview link if one is available.
- Run `npm run play` after a change that players can see or feel, and look at the pictures in `shots/`. It plays the real game without a graphics card. Pick scenes and options in [docs/playtest.md](docs/playtest.md#play-it-automatically). Say in the pull request which scenes you ran, and leave feel, sound and frame rate for Cody to judge.
- After changing land, trees or buildings near a start, take its menu picture again: `ONLY=storegg npm run play -- --script tools/pictures.mjs --size desktop --detail high`.
- Run `npm run memory` after adding buildings, pictures or data files. An iPhone shuts the page down when it takes too much.
- Once Workers Builds is connected, pushes to `main` publish the game. Use previews for review. Keep API tokens out of the repository, browser assets and pull request discussions.

## Handing work between Codex and Claude

Cody switches between the two assistants depending on available credits. Either one may work on any part of the game, so there are no fixed areas.

- Before starting, fetch current `main` and check open pull requests for unfinished work. Finish and merge one change before starting the next, unless Cody asks otherwise.
- Push to your branch often and open the pull request early, so a session that ends partway leaves nothing behind.
- Bring [docs/handoff.md](docs/handoff.md) up to date as the last step of every change: what is live, what is left, new traps.
- Keep a note in the pull request description with three parts: what is done, what is left, and what to test. Update it with each push.
- When Cody says to continue where the other left off, read that note and carry on from the same branch, whatever its prefix. Pull first, add commits on top and never force-push over the other assistant's work.
- Cody does not write code. Explain changes and test steps in plain language, and leave merging to him unless he asks for it.
