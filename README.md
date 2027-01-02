# Work Reports

Web version of the Work Report System: events from Claude Code hooks and the OpenCode plugin are ingested into PostgreSQL, aggregated by `packages/core`, and shown in a React SPA.

Production SPA: https://neo0910.github.io/work-reports/

## Architecture

- **SPA** — React + Vite, published to GitHub Pages. Signs in with Google or GitHub OAuth; access tokens stay in memory, refresh tokens use an httpOnly cookie.
- **API** — Hono on Bun, runs in Docker on a DigitalOcean Droplet. Reads and writes Neon Postgres with per-user isolation.
- **External API access** — Cloudflare Quick Tunnel (`cloudflared`) running next to the API on the Droplet. The public API URL is temporary and changes if the tunnel container is recreated.
- **CLI + MCP** — `@neo0910/work-reports` (published to npm from GitHub Actions). It handles OAuth login, event sync, agent hook/MCP setup and a local stdio MCP server.
- **Database migrations** — Drizzle SQL migrations, applied automatically by the `Deploy API` workflow before the API container restarts.

## Monorepo

- `packages/core` — pure aggregation logic, Zod schemas, timezone-aware day bucketing.
- `apps/api` — Hono API on Bun (consumes `@work-reports/core`), Drizzle schema and migrations, OAuth/auth/token endpoints.
- `apps/cli` — `@neo0910/work-reports`: `login`, `logout`, `init`, `sync`, `status`, `mcp`.
- `apps/web` — React + Vite SPA (Base UI, TanStack Router/Query/Table, CSS Modules), responsive down to 320px with a bottom-sheet dialog layout on phones. Ships as an installable PWA.

## Commands

```sh
bun install
bun test
bun run typecheck
bun run dev:api
bun run dev:web
bun run sync
bun run sync:status
bun run --filter @neo0910/work-reports build
```

The web app is served under `/work-reports/` (GitHub Pages project page). Local dev runs at `http://localhost:5173/work-reports/`.

## Authentication and users

- Each user has one personal workspace; all rows in `events`, `config`, `key_meta`, `daily_entries`, `month_keys` and `months` are scoped by `user_id`.
- SPA login uses Google and/or GitHub OAuth (`/api/auth/google`, `/api/auth/github`). Access is allowlist-only via `AUTH_ALLOWLIST` (`google:email,github:login`); `OWNER_EMAIL` identifies the owner account that owns existing data and gets the `admin` role. `OWNER_GITHUB_LOGIN` optionally links the owner's GitHub login to the same workspace (when omitted, a single `github:` allowlist entry is treated as the owner's).
- SPA access tokens are short-lived JWTs kept in memory; refresh tokens are rotated and stored in an httpOnly cookie on the API domain (cross-site `SameSite=None; Secure` in production, `Lax` on localhost). No tokens are stored in `localStorage`.
- The legacy `API_TOKEN` remains as an admin token: it works with the owner workspace and can call `GET /api/admin/users`.
- Personal CLI tokens (`wr_pat_...`) are created in Settings or via `POST /api/tokens`, stored hashed, and can be revoked.
- OAuth setup: create dev OAuth apps with redirect URIs `http://localhost:3000/api/auth/{google,github}/callback` and prod OAuth apps with `<API_PUBLIC_URL>/api/auth/{google,github}/callback`. Put client IDs/secrets in `apps/api/.env` (dev) and `/opt/work-reports/.env` (prod).
- Existing pre-auth data is migrated to the owner user by migration `0003_multiuser_auth.sql`; the first owner login claims the pre-created owner row.

## CLI and local MCP (`@neo0910/work-reports`)

Requirements: Node >= 20 or Bun. No native binaries.

```sh
npx -y @neo0910/work-reports@latest login
npx -y @neo0910/work-reports@latest init
npx -y @neo0910/work-reports@latest sync
npx -y @neo0910/work-reports@latest status
npx -y @neo0910/work-reports@latest mcp
```

- The published CLI points at the production API by default (the URL is baked in at build time from the repository variable `VITE_API_URL`), so no local backend is needed. Override it with `--api-url <url>` or `WORK_REPORTS_API_URL`; local source runs fall back to `http://localhost:3000`.
- `login` — opens the browser for Google/GitHub OAuth through a loopback callback (`http://127.0.0.1:<port>/callback`) and stores a personal token in `~/.config/work-reports/config.json` (mode 600). Headless fallback: `work-reports login --token <token>` using a token created in Settings. `--provider google|github` selects the provider (default `google`).
- `logout` — removes the stored token.
- `init` — installs event collection, MCP registration and a `/work-reports-sync` slash command for Claude Code and OpenCode (`--agent claude,opencode|all`, `--dry-run`). Existing reporter hooks/plugins (`work-reporter` / `work-reports`) are detected and left alone; config files are backed up as `*.bak` before edits. An existing customized slash command is left unchanged; a previous default slash command is updated in place.
  - Claude Code: hooks in `~/.claude/settings.json`; MCP server `work-reports` in `~/.claude.json` (`mcpServers`); slash command in `~/.claude/commands/work-reports-sync.md`.
  - OpenCode: plugin in `~/.config/opencode/plugins/work-reports/index.ts`; MCP server in `~/.config/opencode/opencode.json(c)` (`mcp.servers`); slash command in `~/.config/opencode/commands/work-reports-sync.md`.
  - The `/work-reports-sync` command asks the agent to call `sync_now`, then `list_pending_days` for the month, `get_day_context` for each pending date/key pair and `save_day_description` with a concise description.
- `sync` — sends new complete lines from `~/.work-reporter/events-YYYY-MM.jsonl` to `POST /api/ingest/events` in batches and stores a per-account byte cursor under `~/.config/work-reports/state/`. The server deduplicates events by `(user_id, hash)`, so re-sending is safe. `--dry-run`, `--month YYYY-MM`, `--batch-size`, `--max-retries` and `--state` are supported.
- `status` — shows login state, API health, cursor and pending bytes (`--json` for machine output).
- `mcp` — stdio MCP server reading the CLI config. Tools: `get_status`, `sync_now`, `list_pending_days`, `get_day_context`, `save_day_description`, `save_key_meta`, `save_month_notes`. The server only exposes context from synced events (including the stored 200-character prompt snippets) and writes through the API; text generation is done by the calling agent.

Legacy environment fallback for local dev: `API_URL` and `API_TOKEN` from `apps/cli/.env` or `apps/api/.env`. `WORK_REPORTS_API_URL`, `WORK_REPORTS_TOKEN`, `WORK_REPORTS_CONFIG_DIR`, `WORK_REPORTER_DIR` override paths/config.

### Publishing the CLI

`.github/workflows/publish-cli.yml` publishes `@neo0910/work-reports` with `npm publish --access public --provenance` from GitHub Actions (`workflow_dispatch` or tags `cli-v*`) using the `NPM_TOKEN` secret (npm granular token with publish rights for `@neo0910`). The build bakes in the default API URL from `vars.VITE_API_URL` (`WORK_REPORTS_DEFAULT_API_URL`; the workflow fails if it is empty). Bump `version` in `apps/cli/package.json` before publishing a new version; the workflow skips if that version already exists. When the tunnel API URL changes, update `VITE_API_URL`, bump the CLI version and publish again.

## Web app

Routes: `/months` (month list), `/months/:month` (monthly summary, daily breakdown, editing, lock/unlock), `/rules` (overrides, merge, drop), `/settings` (account, CLI tokens, rate, timezone and timezone history, tracking) and `/auth/callback` (OAuth exchange). Unauthenticated users see the sign-in screen (`/login` errors are shown there).

### PWA

The production build is a Progressive Web App (installable on iPhone/iPad, Android and desktop):

- **Manifest** — `/work-reports/manifest.webmanifest` with `id`, `start_url` and `scope` under `/work-reports/`, `display: standalone`, theme/background colors and `64/192/512` + `maskable 512` icons. Icons are generated from `apps/web/public/icon.svg`; regenerate with `bun run --filter @work-reports/web pwa:assets`.
- **Service worker** — generated by `vite-plugin-pwa` (Workbox `generateSW`, `registerType: "autoUpdate"`). It precaches the app shell, hashed JS/CSS, icons and the manifest, uses `index.html` as the navigation fallback for SPA routes, cleans up outdated caches and activates updates on the next load.
- **Offline behavior** — the app shell opens offline for any SPA route; API/auth requests are not cached (data stays live and private), and an offline banner explains that data cannot be loaded or saved.
- **Install** — Chrome/Edge/Android: install from the address bar or browser menu. iPhone/iPad Safari: Share → Add to Home Screen. The installed app opens at `/work-reports/` in standalone mode and uses the same OAuth session as the browser tab.
- Service workers require HTTPS; GitHub Pages provides HTTPS in production, and `http://localhost` works for local preview (`vite preview`). In dev mode the service worker is disabled to keep HMR fast.

The API base URL comes from `VITE_API_URL` at build time (default `http://localhost:3000`). For Pages it is set from the repository variable or secret `VITE_API_URL` in `web-pages.yml`. Theme preference is stored under `work-reports.theme`.

To allow the browser to call the API from another origin, list the SPA origins in `CORS_ORIGINS` (comma-separated). Defaults: `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:4173`, `https://neo0910.github.io`. Use `*` to allow any origin.

### Billing rules

- Tracked time is bucketed into local days using the configured timezone and `timezone_history`; a day's seconds are converted to whole minutes rounded up.
- Monthly tracked minutes are the sum of daily tracked values. Manual adjustments can be positive or negative at the daily and monthly level. Daily adjustments belong to a `date + key` cell in `daily_entries`; the monthly adjustment belongs to a `month + key` row in `month_keys`. Report rows expose `dailyManualMinutes`, `monthManualMinutes` and the combined `manualMinutes`. Monthly Edit changes only `monthManualMinutes`, shows the resulting total, and leaves daily adjustments untouched; daily corrections are edited in Daily breakdown.
- `amountUsd` per row is `billedMinutes / 60 * rate_usd_per_hour`, rounded to cents for display only. The month time amount is computed once from the total billed minutes (`round2(totalBilledMinutes / 60 * rate)`), so it is not affected by per-row rounding; for December 2026 that is `$2,385.77` instead of the sum of rounded rows (`$2,385.75`).
- `Shipping, USD` is stored per month in integer cents (`months.shipping_cents`) and edited from the month page (`PUT /api/months/:month/shipping`). The invoice total is `round2(timeAmount + shipping)`. December 2026 has `$10.00` shipping, so the invoice total is `$2,395.77`.
- Invoices are locked with a snapshot, including shipping and the invoice total; while locked, edits and shipping changes return `409`.
- Zero-billed keys with daily rows are kept in the report and shown in the monthly table. Negative billed rows and amounts are highlighted in red.
- Monthly `Notes` are manual overrides when present; otherwise they are generated from daily rows as `Dec 6 · 1:59 · 17:31–19:57 · Description`. The edit dialog shows the generated text when a row has one.

## Connecting the browser

Open https://neo0910.github.io/work-reports/ and sign in with an allowlisted Google account or GitHub login. The production OAuth callback URLs depend on the current tunnel API URL (`API_PUBLIC_URL`); when the tunnel URL changes, update the Google/GitHub redirect URIs, `API_PUBLIC_URL`, `VITE_API_URL` and rebuild Pages.

Retrieve the current tunnel URL from the Droplet:

```sh
ssh -i ~/.ssh/id_ed25519_work_reports_deploy -o IdentitiesOnly=yes deploy@<droplet-host> \
  'docker logs work-reports-tunnel 2>&1 | grep -oE "https://[a-z0-9-]+\.trycloudflare\.com" | tail -1'
```

Never commit or publish tokens, `.env` files, OAuth client secrets, the private SSH key or command output that contains secrets. Use placeholders instead of the real Droplet host in public documentation.

## Deployment

- **API image**: `.github/workflows/api-image.yml` builds `apps/api/Dockerfile` on pushes to `main` and pushes `ghcr.io/neo0910/work-reports-api:latest` (plus a commit-SHA tag) to GHCR. The package must be public so the Droplet can pull it without registry credentials.
- **Droplet**: run `scripts/deploy/bootstrap-droplet.sh` as root once. It creates the `deploy` user, installs Docker, adds the deploy public key and prepares `/opt/work-reports`.
- **Droplet env**: `/opt/work-reports/.env` (not committed, `chmod 600`, owner `deploy`) holds `DATABASE_URL`, `API_TOKEN` (admin), `CORS_ORIGINS`, `PORT`, `API_PUBLIC_URL`, `WEB_APP_URL`, `AUTH_JWT_SECRET`, `AUTH_ALLOWLIST`, `OWNER_EMAIL`, `OWNER_GITHUB_LOGIN` (optional) and OAuth client IDs/secrets. `docker-compose.yml` binds the API to `127.0.0.1:3000` only.
- **API deploy**: `.github/workflows/deploy-api.yml` copies `docker-compose.yml`, pulls the API image, runs `docker compose run --rm --no-deps api bun apps/api/src/db/migrate.ts` (migrations and legacy data backfill) and only then runs `docker compose up -d --no-deps --force-recreate api && docker image prune -f`. If migrations fail, the API is not recreated. Only the API container is recreated; the tunnel container is left running so its public URL stays the same. The workflow uses the GitHub Environment `production` with secrets `SSH_HOST`, `SSH_USER`, `SSH_PRIVATE_KEY` and `SSH_KNOWN_HOSTS`.
- **External API access**: ports 80/443 on the Droplet are occupied by Outline VPN, so `docker-compose.yml` runs `cloudflare/cloudflared` as a Quick Tunnel to `http://api:3000`. The URL changes if the tunnel container is recreated; restarting only the API does not affect it. A stable named Cloudflare Tunnel is the intended replacement.
- **SPA**: `.github/workflows/web-pages.yml` builds the web app with `VITE_API_URL` and publishes `apps/web/dist` to GitHub Pages at `/work-reports/` (with a `404.html` copy for SPA routes). In the repository settings, Pages must use `GitHub Actions` as the source.
- **CI**: `.github/workflows/ci.yml` runs tests, typecheck, web build, CLI build and `npm pack --dry-run`. `publish-cli.yml` publishes the CLI package.

## Environment

`apps/api/.env` (not committed): see `apps/api/.env.example`. Local dev values typically use `API_PUBLIC_URL=http://localhost:3000`, `WEB_APP_URL=http://localhost:5173/work-reports/` and the dev OAuth apps; prod uses the tunnel URL and `WEB_APP_URL=https://neo0910.github.io/work-reports`.

## Not implemented yet

- Stable custom API URL instead of the Quick Tunnel.
- Reading full chat transcripts for descriptions (only stored 200-character prompt snippets are available).
- Agents other than Claude Code and OpenCode, including ZCode.
- Automatic/scheduled sync (run `work-reports sync` manually or from a timer).
