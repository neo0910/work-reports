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

## Environment

`apps/api/.env` (not committed):

```
DATABASE_URL=postgresql://...
API_TOKEN=...
```
