# Work Reports

Web version of the Work Report System: events from Claude Code hooks and the OpenCode plugin are ingested into PostgreSQL, aggregated by `packages/core`, and shown in a React SPA.

Production SPA: https://neo0910.github.io/work-reports/

## Architecture

- **SPA** — React + Vite, published to GitHub Pages. Talks to the API directly from the browser using a runtime base URL and bearer token.
- **API** — Hono on Bun, runs in Docker on a DigitalOcean Droplet. Reads and writes Neon Postgres.
- **External API access** — Cloudflare Quick Tunnel (`cloudflared`) running next to the API on the Droplet. The public API URL is temporary and changes if the tunnel container is recreated.
- **Sync CLI** — reads local event files and posts them to the API with a resumable byte cursor.

## Monorepo

- `packages/core` — pure aggregation logic, Zod schemas, timezone-aware day bucketing.
- `apps/api` — Hono API on Bun (consumes `@work-reports/core`), Drizzle schema and migrations.
- `apps/cli` — syncs `~/.work-reporter/events-YYYY-MM.jsonl` into the API.
- `apps/web` — React + Vite SPA (Base UI, TanStack Router/Query/Table, CSS Modules), responsive down to 320px with a bottom-sheet dialog layout on phones.

## Commands

```sh
bun install
bun test
bun run typecheck
bun run dev:api
bun run dev:web
bun run sync
bun run sync:status
```

The web app is served under `/work-reports/` (GitHub Pages project page). Local dev runs at `http://localhost:5173/work-reports/`.

## Event sync CLI

`bun run sync` sends new lines from `~/.work-reporter/events-YYYY-MM.jsonl` to `POST /api/ingest/events` in batches and stores the byte cursor in `~/.work-reporter/sync-state.json`. A trailing incomplete line is left for the next run; the server deduplicates events by hash, so re-sending is safe. Failed batches are retried and the cursor stays before the failed batch.

```sh
bun run sync -- --dry-run
bun run sync -- --month 2026-12 --batch-size 1000
bun run sync:status
```

The CLI reads `API_URL` (default `http://localhost:3000`) and `API_TOKEN` from the environment, then `apps/cli/.env`, then `apps/api/.env` (for local development). See `apps/cli/.env.example`.

## Web app

Routes: `/months` (month list), `/months/:month` (monthly summary, daily breakdown, editing, lock/unlock), `/rules` (overrides, merge, drop) and `/settings` (rate, timezone and timezone history, tracking, API connection).

The API URL and bearer token are stored in the browser (`localStorage`, key `work-reports.connection.v1`) and entered on the connection screen or in Settings. `VITE_API_URL` and `VITE_API_TOKEN` are only fallback defaults for local development; do not bake a real token into a public build. Theme preference is stored under `work-reports.theme`.

To allow the browser to call the API from another origin, list the SPA origins in `CORS_ORIGINS` (comma-separated). Defaults: `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:4173`, `https://neo0910.github.io`. Use `*` to allow any origin.

### Billing rules

- Tracked time is bucketed into local days using the configured timezone and `timezone_history`; a day's seconds are converted to whole minutes rounded up.
- Monthly tracked minutes are the sum of daily tracked values. Manual adjustments can be positive or negative at the daily and monthly level.
- `amountUsd` per row is `billedMinutes / 60 * rate_usd_per_hour`, rounded to cents for display only. The month time amount is computed once from the total billed minutes (`round2(totalBilledMinutes / 60 * rate)`), so it is not affected by per-row rounding; for December 2026 that is `$2,385.77` instead of the sum of rounded rows (`$2,385.75`).
- `Shipping, USD` is stored per month in integer cents (`months.shipping_cents`) and edited from the month page (`PUT /api/months/:month/shipping`). The invoice total is `round2(timeAmount + shipping)`. December 2026 has `$10.00` shipping, so the invoice total is `$2,395.77`.
- Invoices are locked with a snapshot, including shipping and the invoice total; while locked, edits and shipping changes return `409`.
- Zero-billed keys with daily rows are kept in the report and shown in the monthly table. Negative billed rows and amounts are highlighted in red.
- Monthly `Notes` are manual overrides when present; otherwise they are generated from daily rows as `Dec 6 · 1:59 · 17:31–19:57 · Description`. The edit dialog shows the generated text when a row has one.

## Connecting the browser

Open https://neo0910.github.io/work-reports/ and enter:

- **API URL** — the current public tunnel URL, for example `https://<random-words>.trycloudflare.com`.
- **API token** — the `API_TOKEN` value from `apps/api/.env` or `/opt/work-reports/.env`.

Retrieve the current tunnel URL from the Droplet:

```sh
ssh -i ~/.ssh/id_ed25519_work_reports_deploy -o IdentitiesOnly=yes deploy@<droplet-host> \
  'docker logs work-reports-tunnel 2>&1 | grep -oE "https://[a-z0-9-]+\.trycloudflare\.com" | tail -1'
```

Retrieve the token without printing it and copy it to the clipboard:

```sh
grep '^API_TOKEN=' ~/projects/work-reports/apps/api/.env | cut -d= -f2- | pbcopy
```

or from the Droplet:

```sh
ssh -i ~/.ssh/id_ed25519_work_reports_deploy -o IdentitiesOnly=yes deploy@<droplet-host> \
  'grep "^API_TOKEN=" /opt/work-reports/.env | cut -d= -f2-' | pbcopy
```

Never commit or publish the token, `.env` files, the private SSH key or command output that contains secrets. Use placeholders instead of the real Droplet host in public documentation.

## Deployment

- **API image**: `.github/workflows/api-image.yml` builds `apps/api/Dockerfile` on pushes to `main` and pushes `ghcr.io/neo0910/work-reports-api:latest` (plus a commit-SHA tag) to GHCR. The package must be public so the Droplet can pull it without registry credentials.
- **Droplet**: run `scripts/deploy/bootstrap-droplet.sh` as root once. It creates the `deploy` user, installs Docker, adds the deploy public key and prepares `/opt/work-reports`.
- **Droplet env**: `/opt/work-reports/.env` (not committed, `chmod 600`, owner `deploy`) holds `DATABASE_URL`, `API_TOKEN`, `CORS_ORIGINS` and `PORT`. `docker-compose.yml` binds the API to `127.0.0.1:3000` only.
- **API deploy**: `.github/workflows/deploy-api.yml` copies `docker-compose.yml` to the Droplet and runs `docker compose pull api && docker compose up -d --no-deps --force-recreate api && docker image prune -f`. Only the API container is recreated; the tunnel container is left running so its public URL stays the same. The workflow uses the GitHub Environment `production` with secrets `SSH_HOST`, `SSH_USER`, `SSH_PRIVATE_KEY` and `SSH_KNOWN_HOSTS`. Trigger it manually with `gh workflow run deploy-api.yml -R neo0910/work-reports --ref main`.
- **External API access**: ports 80/443 on the Droplet are occupied by Outline VPN, so `docker-compose.yml` runs `cloudflare/cloudflared` as a Quick Tunnel to `http://api:3000`. The URL changes if the tunnel container is recreated; restarting only the API does not affect it. A stable named Cloudflare Tunnel is the intended replacement.
- **SPA**: `.github/workflows/web-pages.yml` builds the web app and publishes `apps/web/dist` to GitHub Pages at `/work-reports/` (with a `404.html` copy for SPA routes). In the repository settings, Pages must use `GitHub Actions` as the source. Pushes touching `apps/web`, `packages/core`, `package.json`, `bun.lock` or `tsconfig.base.json` redeploy it automatically.

## Environment

`apps/api/.env` (not committed):

```
DATABASE_URL=postgresql://...
API_TOKEN=...
# optional: CORS_ORIGINS=http://localhost:5173,https://neo0910.github.io
```

## Not implemented yet

- Stable custom API URL instead of the Quick Tunnel.
- The local event cursor can lag behind `~/.work-reporter/events-2026-12.jsonl`; run `bun run sync` to ingest newer events (this changes report totals).
