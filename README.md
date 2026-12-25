# Work Reports

Web version of the Work Report System: events from Claude Code hooks and the OpenCode plugin are ingested into PostgreSQL, aggregated by `packages/core`, and shown in a React SPA.

## Monorepo

- `packages/core` — pure aggregation logic, Zod schemas, timezone-aware day bucketing.
- `apps/api` — Hono API on Bun (consumes `@work-reports/core`).
- `apps/cli` — syncs `~/.work-reporter/events-YYYY-MM.jsonl` into the API with a resumable byte cursor.
- `apps/web` — React + Vite SPA (Base UI, TanStack Router/Query/Table, CSS Modules).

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

The web app is served under `/work-reports/` (GitHub Pages project page).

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

## Deployment

- **API image**: `.github/workflows/api-image.yml` builds `apps/api/Dockerfile` on pushes to `main` and pushes `ghcr.io/neo0910/work-reports-api:latest` (plus a commit-SHA tag) to GHCR. The package must be public so the Droplet can pull it without registry credentials.
- **Droplet**: run `scripts/deploy/bootstrap-droplet.sh` as root once. It creates the `deploy` user, installs Docker, adds the deploy public key and prepares `/opt/work-reports`.
- **Droplet env**: `/opt/work-reports/.env` (not committed, `chmod 600`, owner `deploy`) holds `DATABASE_URL`, `API_TOKEN` and `CORS_ORIGINS`. `docker-compose.yml` binds the API to `127.0.0.1:3000` only.
- **API deploy**: `.github/workflows/deploy-api.yml` copies `docker-compose.yml` to the Droplet and runs `docker compose pull api && docker compose up -d`. It uses the GitHub Environment `production` with secrets `SSH_HOST`, `SSH_USER`, `SSH_PRIVATE_KEY` and `SSH_KNOWN_HOSTS`.
- **External API access**: port 80/443 on the Droplet are occupied by Outline VPN, so `docker-compose.yml` also runs a `cloudflared` Quick Tunnel to `http://api:3000`. Its current URL is in `docker logs work-reports-tunnel` (it changes when the tunnel container is recreated). Later this should be replaced by a named Cloudflare Tunnel or Caddy on a dedicated domain.
- **SPA**: `.github/workflows/web-pages.yml` builds the web app and publishes `apps/web/dist` to GitHub Pages at `/work-reports/` (with a `404.html` copy for SPA routes). In the repository settings, Pages must use `GitHub Actions` as the source.

## Environment

`apps/api/.env` (not committed):

```
DATABASE_URL=postgresql://...
API_TOKEN=...
# optional: CORS_ORIGINS=http://localhost:5173,https://neo0910.github.io
```
