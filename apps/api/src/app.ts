import { Hono } from "hono";

const app = new Hono().basePath("/api").get("/health", (c) => c.json({ ok: true }));

export type AppType = typeof app;
export { app };
