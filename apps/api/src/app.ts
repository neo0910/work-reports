import { createHash } from "node:crypto";
import { zValidator } from "@hono/zod-validator";
import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import {
  configSchema,
  eventsBatchSchema,
  monthSchema,
  type Event as EventInput,
} from "@work-reports/core";
import { and, eq } from "drizzle-orm";
import { db } from "./db.ts";
import { dailyEntries, events, keyMeta, monthKeys } from "./db/schema.ts";
import {
  draftKeyMeta,
  getConfigData,
  getMonthReport,
  isMonthLocked,
  listMonths,
  lockMonth,
  saveConfigData,
  timeZoneOf,
  unlockMonth,
  updateMonthShipping,
} from "./report.ts";

const jsonError = (result: { success: boolean; error?: unknown }, c: Context) => {
  if (result.success) return;
  const issues = (result.error as { issues?: unknown } | undefined)?.issues ?? [];
  return c.json({ error: "Invalid request", issues }, 400);
};

const monthParam = z.object({ month: monthSchema });
const keyParam = z.object({ key: z.string().min(1).max(300) });
const dayKeyParam = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  key: z.string().min(1).max(300),
});

const dailyEntryBody = z.object({
  manualMinutes: z.number().int().min(-24 * 60).max(24 * 60).optional(),
  description: z.string().max(2000).optional(),
});
const monthKeyBody = z.object({
  notes: z.string().max(2000).optional(),
  manualMinutes: z.number().int().min(-24 * 60 * 31).max(24 * 60 * 31).optional(),
});
const keyMetaBody = z.object({
  title: z.string().max(500).optional(),
  description: z.string().max(5000).optional(),
  source: z.enum(["manual", "auto", "linear"]).optional(),
});
const lockBody = z.object({ invoiceNumber: z.string().max(50).optional() });
const shippingBody = z.object({ shippingUsd: z.number().finite().min(0).max(1_000_000) });

function eventHash(e: EventInput): string {
  const parts = [
    e.t,
    e.ev,
    e.sid,
    e.cwd ?? "",
    e.repo ?? "",
    e.branch ?? "",
    e.tool ?? "",
    e.file ?? "",
    e.cmd ?? "",
    e.prompt ?? "",
  ];
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

const DEFAULT_CORS_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173", "https://neo0910.github.io"];

function allowedOrigins(): string[] {
  const raw = process.env.CORS_ORIGINS;
  if (!raw) return DEFAULT_CORS_ORIGINS;
  return raw.split(",").map((origin) => origin.trim()).filter(Boolean);
}

const app = new Hono().basePath("/api");

app.use(
  "/*",
  cors({
    origin: (origin) => {
      const allowed = allowedOrigins();
      if (allowed.includes("*")) return origin || "*";
      return allowed.includes(origin) ? origin : undefined;
    },
    allowMethods: ["GET", "POST", "PUT", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
  }),
);

app.get("/health", (c) => c.json({ ok: true }));

app.use("/*", async (c, next) => {
  const token = process.env.API_TOKEN;
  if (!token) return c.json({ error: "API_TOKEN is not configured" }, 500);
  if (c.req.header("authorization") !== `Bearer ${token}`) return c.json({ error: "Unauthorized" }, 401);
  return next();
});

app.post("/ingest/events", zValidator("json", eventsBatchSchema, jsonError), async (c) => {
  const { events: incoming } = c.req.valid("json");
  let inserted = 0;
  const fresh: EventInput[] = [];
  for (let i = 0; i < incoming.length; i += 1000) {
    const chunk = incoming.slice(i, i + 1000);
    const rows = chunk.map((e) => ({
      hash: eventHash(e),
      t: e.t,
      ev: e.ev,
      sid: e.sid,
      cwd: e.cwd ?? null,
      repo: e.repo ?? null,
      branch: e.branch ?? null,
      tool: e.tool ?? null,
      file: e.file ?? null,
      cmd: e.cmd ?? null,
      prompt: e.prompt ?? null,
    }));
    const back = await db.insert(events).values(rows).onConflictDoNothing().returning({ hash: events.hash });
    inserted += back.length;
    if (back.length > 0) {
      const hashes = new Set(back.map((r) => r.hash));
      for (let j = 0; j < chunk.length; j++) {
        if (hashes.has(rows[j]!.hash)) fresh.push(chunk[j]!);
      }
    }
  }
  await draftKeyMeta(fresh);
  return c.json({ received: incoming.length, inserted });
});

app.get("/config", async (c) => {
  const config = await getConfigData();
  const parsed = configSchema.safeParse(config);
  return c.json(parsed.success ? { ...parsed.data, timezone: timeZoneOf(config) } : { timezone: timeZoneOf(config) });
});

app.put("/config", zValidator("json", configSchema, jsonError), async (c) => {
  const data = c.req.valid("json") as Record<string, unknown>;
  await saveConfigData(data);
  return c.json(data);
});

app.get("/months", async (c) => {
  return c.json({ months: await listMonths() });
});

app.get("/months/:month/report", zValidator("param", monthParam, jsonError), async (c) => {
  const { month } = c.req.valid("param");
  return c.json(await getMonthReport(month));
});

app.post("/months/:month/lock", zValidator("param", monthParam, jsonError), zValidator("json", lockBody, jsonError), async (c) => {
  const { month } = c.req.valid("param");
  const { invoiceNumber } = c.req.valid("json");
  const existing = await isMonthLocked(month);
  if (existing) {
    const report = await getMonthReport(month);
    return c.json(report);
  }
  const report = await lockMonth(month, invoiceNumber);
  return c.json(report);
});

app.put(
  "/months/:month/shipping",
  zValidator("param", monthParam, jsonError),
  zValidator("json", shippingBody, jsonError),
  async (c) => {
    const { month } = c.req.valid("param");
    const { shippingUsd } = c.req.valid("json");
    if (await isMonthLocked(month)) return c.json({ error: "Month is locked" }, 409);
    await updateMonthShipping(month, shippingUsd);
    return c.json(await getMonthReport(month));
  },
);

app.post("/months/:month/unlock", zValidator("param", monthParam, jsonError), async (c) => {
  const { month } = c.req.valid("param");
  return c.json(await unlockMonth(month));
});

app.put(
  "/days/:date/entries/:key",
  zValidator("param", dayKeyParam, jsonError),
  zValidator("json", dailyEntryBody, jsonError),
  async (c) => {
    const { date, key } = c.req.valid("param");
    const body = c.req.valid("json");
    if (await isMonthLocked(date.slice(0, 7))) return c.json({ error: "Month is locked" }, 409);
    const existing = await db
      .select()
      .from(dailyEntries)
      .where(and(eq(dailyEntries.date, date), eq(dailyEntries.key, key)))
      .limit(1);
    const row = {
      date,
      key,
      manualMinutes: body.manualMinutes ?? existing[0]?.manualMinutes ?? 0,
      description: body.description ?? existing[0]?.description ?? "",
      updatedAt: new Date(),
    };
    await db
      .insert(dailyEntries)
      .values(row)
      .onConflictDoUpdate({ target: [dailyEntries.date, dailyEntries.key], set: row });
    return c.json(row);
  },
);

app.put(
  "/months/:month/keys/:key",
  zValidator("param", keyParam.extend({ month: monthSchema }), jsonError),
  zValidator("json", monthKeyBody, jsonError),
  async (c) => {
    const { month, key } = c.req.valid("param");
    const body = c.req.valid("json");
    if (await isMonthLocked(month)) return c.json({ error: "Month is locked" }, 409);
    const existing = await db
      .select()
      .from(monthKeys)
      .where(and(eq(monthKeys.month, month), eq(monthKeys.key, key)))
      .limit(1);
    const row = {
      month,
      key,
      notes: body.notes ?? existing[0]?.notes ?? "",
      manualMinutes: body.manualMinutes ?? existing[0]?.manualMinutes ?? 0,
      updatedAt: new Date(),
    };
    await db.insert(monthKeys).values(row).onConflictDoUpdate({ target: [monthKeys.month, monthKeys.key], set: row });
    return c.json(row);
  },
);

app.put("/key-meta/:key", zValidator("param", keyParam, jsonError), zValidator("json", keyMetaBody, jsonError), async (c) => {
  const { key } = c.req.valid("param");
  const body = c.req.valid("json");
  const existing = await db.select().from(keyMeta).where(eq(keyMeta.key, key)).limit(1);
  const row = {
    key,
    title: body.title ?? existing[0]?.title ?? key,
    description: body.description ?? existing[0]?.description ?? "",
    source: body.source ?? "manual",
    updatedAt: new Date(),
  };
  await db.insert(keyMeta).values(row).onConflictDoUpdate({ target: keyMeta.key, set: row });
  return c.json(row);
});

export type AppType = typeof app;
export { app };
