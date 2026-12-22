# Working together on Fall Line

This is the Three.js wingsuit game. Start with [README.md](README.md) and [the architecture notes](docs/development.md). The Cloudflare deployment is described in [docs/cloudflare.md](docs/cloudflare.md).

- Start from current `main`. When collaborating, use a short branch such as `codex/flight` or `claude/terrain` for each independent change. Check open pull requests for work on the same files and preserve other contributors' edits.
- Keep generated pilot models and their Blender scripts together. Check animation, collision and replay whenever flight state changes. Use [docs/playtest.md](docs/playtest.md) for device checks.
- Run `npm ci` in a fresh checkout, then `npm run check:cloudflare`. Report the checks run, any remaining limitations and the preview link if one is available.
- Once Workers Builds is connected, pushes to `main` publish the game. Use previews for review. Keep API tokens out of the repository, browser assets and pull request discussions.
