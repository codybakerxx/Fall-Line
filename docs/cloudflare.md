# Publish Fall Line on Cloudflare

[Open Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) · [GitHub repository](https://github.com/codybakerxx/Fall-Line) · [Review pull requests](https://github.com/codybakerxx/Fall-Line/pulls)

Fall Line is a browser game. Cloudflare Workers can serve the complete static build from `dist/`. The public game will have its own HTTPS address. The existing private preview and its login are independent. High scores and preferences live in the browser for each hostname.

## One-time account setup

1. Sign in to Cloudflare. In **Workers & Pages**, select **Create application**, then **GitHub** or **Continue with GitHub**. Choose the account where you want the game to live.
2. When installing the Cloudflare GitHub app, select **Only select repositories** and grant access to **codybakerxx/Fall-Line**. If the app is already installed for other projects, keep those permissions and add Fall-Line under [GitHub app settings](https://github.com/settings/installations).
3. Choose the existing repository. Use the settings below and leave build variables empty. If Cloudflare asks for the account's first `workers.dev` subdomain, choose the account label you want to share publicly.
4. Select **Save and Deploy**. The first build installs dependencies, runs the game tests, builds the site and checks the output. The resulting production URL appears in Cloudflare. Open that URL in a private browser window to confirm players can reach **Start flight**.
5. In the Worker settings, open **Build → Branch control** and enable **Preview builds** for development branches. Some dashboard versions put this under **Builds → Previews Base**. Keep the default preview command. Use a separate branch for each change and open a pull request to get a review link.

| Setting | Value |
| --- | --- |
| Worker name | `fall-line` (must match `wrangler.jsonc`) |
| Repository | `codybakerxx/Fall-Line` |
| Production branch | `main` |
| Root directory | Default repository root |
| Build command | `npm run build:cloudflare` |
| Deploy command | `npx wrangler deploy` |
| Preview command | `npx wrangler preview` |
| API token | Let Cloudflare create and manage the build token |
| Static output | `./dist` is set in `wrangler.jsonc` |

If a Worker named `fall-line` already exists, check what it serves before connecting it. For the same game, use that Worker's **Settings → Builds → Connect**. For an unrelated service, change the name in the repository and match it in the dashboard. An existing public address must never be overwritten by accident.

### Credentials

The game needs no API keys. Leave GitHub Actions secrets empty for this deployment. Keep Cloudflare tokens, account keys and personal credentials out of commits, chat and `VITE_*` variables. Every file in `public/` ships to the browser. The GitHub repository is public, and a preview link can be public too. Give each coding assistant access to this repository through its own GitHub connection. Only trusted contributors should be able to push branches that run in Cloudflare Builds.

## Review and release

- Use the shared [working agreement](../AGENTS.md) for branch and test conventions. The Cloudflare GitHub app reports build status. After preview builds are enabled, its pull request comment can include a playable preview URL.
- Test a jump on desktop and touch, switch to High, deploy the canopy and play a crash replay. This exercises the large GLBs, terrain textures, lighting and lazy-loaded physics bundle. Use F3 on desktop to show frame timing.
- Merge the reviewed change into `main` to publish it. A push directly to `main` also starts a production build. The build command stops before deployment if a test, Vite build or asset check fails.
- To undo a bad game change, revert its commit on GitHub and let the previous code rebuild. Check the newest deployment and reload the game. For urgent recovery, use the Worker's deployment history to roll back to the previous working version, then reconcile the repository.

## Developer checks

Use the Node version in `.node-version` for these commands in a clean checkout.

```sh
npm ci
npm run check:cloudflare
npm run preview:cloudflare
```

The check runs the full build and a Wrangler dry run. It does not publish. With the local preview running, use a second terminal to check all served game files against the local build.

```sh
node tools/check-cloudflare.mjs http://127.0.0.1:8787/
```

To check a live release, pass its bare HTTPS origin to that same command from the matching built revision. The optional comparison downloads the public game files and requires byte-for-byte agreement. HTML rewriting or injected analytics will appear as mismatches. Inspect any difference before concluding that a build is stale.

Vite gives compiled bundles and fonts content hashes. Only those files receive immutable caching. The page, pilot models and environment maps retain their stable names and revalidate. The standalone 404 keeps a missing GLB or script from silently returning the main game page.

## Cloudflare references

- [Connect a GitHub repository](https://developers.cloudflare.com/workers/ci-cd/builds/)
- [Build commands and Cloudflare-managed tokens](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
- [Branch controls and previews](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/)
- [Static assets](https://developers.cloudflare.com/workers/static-assets/)
- [Static asset limits](https://developers.cloudflare.com/workers/platform/limits/)
