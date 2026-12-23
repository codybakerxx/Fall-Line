# Publish Fall Line on Cloudflare

[Open Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) · [GitHub repository](https://github.com/codybakerxx/Fall-Line) · [Review pull requests](https://github.com/codybakerxx/Fall-Line/pulls)

Fall Line is a browser game. Cloudflare Workers can serve the complete static build from `dist/`. The public game will have its own HTTPS address. The existing private preview and its login are independent. High scores and preferences live in the browser for each hostname.

## One-time account setup

1. Sign in to Cloudflare. In **Workers & Pages**, select **Create application**, then **GitHub** or **Continue with GitHub**. Choose the account where you want the game to live.
2. When installing the Cloudflare GitHub app, select **Only select repositories** and grant access to **codybakerxx/Fall-Line**. If the app is already installed for other projects, keep those permissions and add Fall-Line under [GitHub app settings](https://github.com/settings/installations).
3. Choose the existing repository. Use the settings below and leave build variables empty. If Cloudflare asks for the account's first `workers.dev` subdomain, choose the account label you want to share publicly.
4. Select **Save and Deploy**. The first build installs dependencies, runs the game tests, builds the site and checks the output. The resulting production URL appears in Cloudflare. Open that URL in a private browser window to confirm players can reach **Start flight**.
5. In the Worker settings, open **Builds → Previews Base** and turn on **Builds for Preview branches**. Some dashboard versions list the build toggle under **Build → Branch control**. Under **Domains → Worker URL**, enable **Production** for the public game and **Preview** for test links. The switches are independent. Preview links are public by default.
6. Open a pull request from a development branch. When the build succeeds, look in the Worker's **Previews** section or the Cloudflare comment on GitHub for the playable link. The empty `previews` block in `wrangler.jsonc` tells Wrangler to use the branch's static assets without extra bindings.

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

If Cloudflare reports that the project is disconnected from Git, check **Cloudflare Workers & Pages → Configure → Repository access** in [GitHub app settings](https://github.com/settings/installations). Add Fall-Line if missing, preserve other projects, save, and refresh Cloudflare. If prompted, authorize the GitHub app. A build token cannot restore GitHub repository access. Check **Deployments → View build history** for the result and retry a failed build after restoring access.

The game needs no API keys. Leave GitHub Actions secrets empty for this deployment. Keep Cloudflare tokens, account keys and personal credentials out of commits, chat and `VITE_*` variables. Every file in `public/` ships to the browser. The GitHub repository is public, and a preview link can be public too. Give each coding assistant access to this repository through its own GitHub connection. Only trusted contributors should be able to push branches that run in Cloudflare Builds.

## Verify the Git connection

After restoring repository access, push a change to a development branch with an open pull request. In **Deployments → View build history**, look for that branch and its latest commit. An older manual deployment does not confirm that Cloudflare received the new push. If the preview succeeds without a link, check **Domains → Worker URL → Preview** and retry the branch build.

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
- [Wrangler preview configuration](https://developers.cloudflare.com/workers/previews/configuration/)
- [Static assets](https://developers.cloudflare.com/workers/static-assets/)
- [Static asset limits](https://developers.cloudflare.com/workers/platform/limits/)
