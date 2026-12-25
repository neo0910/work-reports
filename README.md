# Work Reports

Web version of the Work Report System: events from Claude Code hooks and the OpenCode plugin are ingested into PostgreSQL, aggregated by `packages/core`, and shown in a React SPA.

## Monorepo

- `packages/core` — pure aggregation logic, Zod schemas, timezone-aware day bucketing.
- `apps/api` — Hono API on Bun (consumes `@work-reports/core`).
- `apps/web` — React + Vite SPA (Base UI, TanStack Router/Query/Table, CSS Modules).

## Commands

```sh
bun install
bun test
bun run typecheck
bun run dev:api
bun run dev:web
```

The web app is served under `/work-reports/` (GitHub Pages project page).

## Environment

`apps/api/.env` (not committed):

```
DATABASE_URL=postgresql://...
API_TOKEN=...
```
