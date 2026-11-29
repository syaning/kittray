# Website and online-tool deployment

The Astro website and the existing React / WASM tool app are separate Cloudflare Workers Static Assets deployments. Downloads are hosted by public GitHub Releases. No R2 bucket or application server is required.

## Production origins

- Website: <https://kittray-site.khronosyn.workers.dev/>
- Online tools: <https://kittray-app.khronosyn.workers.dev/>
- Downloads: <https://github.com/syaning/kittray/releases/latest>

Use these origins for subsequent manual deployments:

```sh
pnpm deploy:app
SITE_URL=https://kittray-site.khronosyn.workers.dev \
PUBLIC_APP_URL=https://kittray-app.khronosyn.workers.dev \
REQUIRE_FRESH_RELEASES=true pnpm deploy:site
```

Verify the deployed pages and tools with Chrome installed:

```sh
SITE_TEST_URL=https://kittray-site.khronosyn.workers.dev \
APP_TEST_URL=https://kittray-app.khronosyn.workers.dev pnpm test:site
APP_TEST_URL=https://kittray-app.khronosyn.workers.dev pnpm test:web
```

## Local development

Use Node.js 24.22 or later within the Node.js 24 release line and the pinned pnpm version. Install the dependencies at the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build:web
pnpm dev:site
pnpm preview
```

The website uses port 4321 and links to the tool app on port 4173 by default. It uses a separate color-theme key and does not register a service worker.

```sh
pnpm check:site
pnpm build:site
pnpm preview:site
pnpm test:site
```

Both preview servers must be running for website tests. Runtime reports and screenshots are written under `artifacts/`. `site/src/generated/releases.json` is build output and is not committed.

## First deployment

The project uses the pinned Cloudflare CLI (`cf`), not a Wrangler configuration. Build static assets with the project's scripts, then deploy those directories. This avoids framework auto-configuration and ensures the Rust / WASM build steps are included.

```sh
pnpm exec cf auth login
pnpm exec cf auth whoami
pnpm deploy:app
```

Complete the browser authorization yourself. If more than one account is available, set `CLOUDFLARE_ACCOUNT_ID` to the intended account before deployment. The app Worker is named `kittray-app`.

Use the actual returned workers.dev origins to configure the website:

```sh
SITE_URL=https://kittray-site.ACCOUNT-SUBDOMAIN.workers.dev \
PUBLIC_APP_URL=https://kittray-app.ACCOUNT-SUBDOMAIN.workers.dev \
pnpm deploy:site
```

Replace `ACCOUNT-SUBDOMAIN` with your account's real workers.dev subdomain. The website Worker is named `kittray-site`. A deployment refuses missing, non-HTTPS, or placeholder origins so production pages cannot accidentally link to localhost.

For verification without publishing, build first and run:

```sh
(cd site && pnpm exec cf deploy ./dist --dry-run)
(cd web && pnpm exec cf deploy ./dist --dry-run)
```

Static assets are served without a user Worker entrypoint. The website uses generated HTML and a custom 404 page; the tool app keeps its existing hash routes and offline worker.

## GitHub Actions

The `Website` workflow builds and tests on pull requests and pushes to `main`. It also rebuilds after published releases and successful `Release` workflow runs. The latter is necessary because releases created with the workflow's GitHub token do not trigger another release workflow event.

CI installs the Rust WASM target and wasm-bindgen 0.2.100 for the tool build. It tests the website, all tool UI operations, and Cloudflare's assets-only deployment format. PR builds are retained as artifacts for seven days.

To enable production deployment, configure these repository secrets:

- `CLOUDFLARE_API_TOKEN`: a deployment token scoped to the intended account, with the permissions required for Workers script and workers.dev deployment.
- `CLOUDFLARE_ACCOUNT_ID`: the intended account ID.

Configure these repository variables:

- `KITTRAY_SITE_URL`: the real public website origin.
- `KITTRAY_APP_URL`: the real tool-app origin.
- `CLOUDFLARE_DEPLOY_ENABLED`: `true` after the credentials and origins are configured.

Tokens are passed only to deployment steps, never into frontend code. Fork pull requests do not deploy. A local `cf` login does not automatically create CI secrets.

## GitHub Releases

Run the `Release` workflow manually with a tag matching `package.json`, or push a matching `v*` tag. The workflow builds and tests on a macOS Apple Silicon runner, creates a draft release, uploads the verified archives and checksums, then publishes it. It refuses to replace already published assets.

The website fetches stable, published releases from the public GitHub API at build time. Drafts, prereleases, incomplete uploads, and off-site download URLs are excluded. An unavailable API can reuse a local snapshot; production CI requires fresh data. With no published release, the website honestly shows an unpublished state instead of broken download links.

Downloads remain direct GitHub URLs. The website's download page groups verified assets and links to release notes, historical versions, and checksums.

## Custom domains later

Bind the desired domains to the existing Workers, update `SITE_URL` and `PUBLIC_APP_URL` (and the matching GitHub variables), then rebuild the website. Canonical URLs, sitemap URLs, social metadata, and app links are generated from those origins.
