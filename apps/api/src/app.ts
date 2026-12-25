import { createHash } from "node:crypto";
import { zValidator } from "@hono/zod-validator";
import { Hono, type Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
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
  authenticateBearer,
  consumeAuthCode,
  createAuthCode,
  createOAuthState,
  createPersonalToken,
  createSession,
  envValue,
  exchangeOAuthCode,
  findOrCreateOAuthUser,
  isAllowedIdentity,
  isLoopbackRedirect,
  issueAccessToken,
  listPersonalTokens,
  listUsers,
  providerAuthorizationUrl,
  publicUser,
  revokePersonalToken,
  revokeSession,
  rotateSession,
  userById,
  verifyOAuthState,
  apiPublicUrl,
  type AuthUser,
  type OAuthProvider,
} from "./auth.ts";
import {
  draftKeyMeta,
  getConfigData,
  getDayContext,
  getMonthReport,
  isMonthLocked,
  listMonths,
  lockMonth,
  pendingDescriptions,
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
const exchangeBody = z.object({ code: z.string().min(1).max(500) });
const tokenCreateBody = z.object({ name: z.string().min(1).max(100) });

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

function isSecureCookie(): boolean {
  return apiPublicUrl().startsWith("https://");
}

function isLocalApi(): boolean {
  try {
    const url = new URL(apiPublicUrl());
    return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

function refreshCookieOptions() {
  return isLocalApi()
    ? ({ httpOnly: true, secure: false, sameSite: "Lax", path: "/api/auth" } as const)
    : ({ httpOnly: true, secure: true, sameSite: "None", path: "/api/auth" } as const);
}

function setRefreshCookie(c: Context, token: string): void {
  setCookie(c, "wr_refresh", token, { ...refreshCookieOptions(), maxAge: 30 * 24 * 60 * 60 });
}

function clearRefreshCookie(c: Context): void {
  const { httpOnly, secure, sameSite, path } = refreshCookieOptions();
  deleteCookie(c, "wr_refresh", { path, secure, sameSite, httpOnly });
}

function setOAuthStateCookie(c: Context, nonce: string): void {
  setCookie(c, "oauth_state", nonce, {
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: "Lax",
    path: "/api/auth",
    maxAge: 600,
  });
}

type AppEnv = { Variables: { user: AuthUser } };

function currentUser(c: Context<AppEnv>): AuthUser {
  return c.get("user");
}

function parseProvider(value: string | undefined): OAuthProvider | null {
  return value === "google" || value === "github" ? value : null;
}

const app = new Hono<AppEnv>().basePath("/api");

app.use(
  "/*",
  cors({
    origin: (origin) => {
      const allowed = allowedOrigins();
      if (allowed.includes("*")) return origin || "*";
      return allowed.includes(origin) ? origin : undefined;
    },
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    credentials: true,
    maxAge: 600,
  }),
);

app.get("/health", (c) => c.json({ ok: true }));

app.get("/auth/providers", (c) =>
  c.json({
    google: !!envValue("GOOGLE_CLIENT_ID") && !!envValue("GOOGLE_CLIENT_SECRET"),
    github: !!envValue("GITHUB_CLIENT_ID") && !!envValue("GITHUB_CLIENT_SECRET"),
  }),
);

async function userFromRequest(c: Context<AppEnv>): Promise<AuthUser | null> {
  const header = c.req.header("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  return token ? authenticateBearer(token) : null;
}

app.get("/auth/me", async (c) => {
  const user = await userFromRequest(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  return c.json({ user: publicUser(user) });
});

app.get("/auth/:provider", (c) => {
  const provider = parseProvider(c.req.param("provider"));
  if (!provider) return c.json({ error: "Unknown provider" }, 404);
  try {
    const { state, nonce } = createOAuthState("spa");
    setOAuthStateCookie(c, nonce);
    return c.redirect(providerAuthorizationUrl(provider, state));
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : "OAuth is not configured" }, 500);
  }
});

app.get("/auth/cli/start", (c) => {
  const provider = parseProvider(c.req.query("provider") ?? "google");
  if (!provider) return c.json({ error: "Unknown provider" }, 400);
  const redirectUri = c.req.query("redirect_uri") ?? "";
  if (!isLoopbackRedirect(redirectUri)) return c.json({ error: "redirect_uri must be a loopback callback URL" }, 400);
  try {
    const clientState = c.req.query("state")?.slice(0, 200);
    const { state, nonce } = createOAuthState("cli", redirectUri, clientState);
    setOAuthStateCookie(c, nonce);
    return c.redirect(providerAuthorizationUrl(provider, state));
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : "OAuth is not configured" }, 500);
  }
});

app.get("/auth/:provider/callback", async (c) => {
  const provider = parseProvider(c.req.param("provider"));
  const webUrl = (envValue("WEB_APP_URL") ?? "http://localhost:5173/work-reports").replace(/\/+$/, "");
  const fail = (message: string) => c.redirect(`${webUrl}/login?error=${encodeURIComponent(message)}`);
  if (!provider) return fail("Unknown provider");
  const code = c.req.query("code");
  const state = c.req.query("state");
  const nonce = getCookie(c, "oauth_state") ?? "";
  deleteCookie(c, "oauth_state", { path: "/api/auth" });
  if (!code || !state) return fail("OAuth was cancelled");
  if (c.req.query("error")) return fail(c.req.query("error") ?? "OAuth error");
  const parsedState = verifyOAuthState(state, nonce);
  if (!parsedState) return fail("OAuth state is invalid or expired");

  try {
    const profile = await exchangeOAuthCode(provider, code);
    if (!isAllowedIdentity(provider, profile.email, profile.login)) return fail("This account is not allowed to sign in");
    const user = await findOrCreateOAuthUser({ provider, ...profile });
    if (parsedState.mode === "cli" && parsedState.redirectUri) {
      const cliCode = await createAuthCode(user.id, "cli_login");
      const target = new URL(parsedState.redirectUri);
      target.searchParams.set("code", cliCode);
      target.searchParams.set("state", parsedState.clientState ?? parsedState.n);
      return c.redirect(target.toString());
    }
    const authCode = await createAuthCode(user.id, "spa_exchange");
    return c.redirect(`${webUrl}/auth/callback?code=${encodeURIComponent(authCode)}`);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "OAuth failed");
  }
});

app.post("/auth/exchange", zValidator("json", exchangeBody, jsonError), async (c) => {
  const { code } = c.req.valid("json");
  const userId = await consumeAuthCode(code, "spa_exchange");
  if (!userId) return c.json({ error: "Invalid or expired code" }, 400);
  const user = await userById(userId);
  if (!user) return c.json({ error: "Account not found" }, 400);
  const refreshToken = await createSession(user.id);
  setRefreshCookie(c, refreshToken);
  const access = await issueAccessToken(user);
  return c.json({ ...access, user: publicUser(user) });
});

app.post("/auth/refresh", async (c) => {
  const refreshToken = getCookie(c, "wr_refresh");
  if (!refreshToken) return c.json({ error: "Unauthorized" }, 401);
  const rotated = await rotateSession(refreshToken);
  if (!rotated) {
    clearRefreshCookie(c);
    return c.json({ error: "Unauthorized" }, 401);
  }
  const user = await userById(rotated.userId);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  setRefreshCookie(c, rotated.refreshToken);
  const access = await issueAccessToken(user);
  return c.json({ ...access, user: publicUser(user) });
});

app.post("/auth/logout", async (c) => {
  const refreshToken = getCookie(c, "wr_refresh");
  if (refreshToken) await revokeSession(refreshToken);
  clearRefreshCookie(c);
  return c.json({ ok: true });
});

app.post("/auth/cli/exchange", zValidator("json", exchangeBody, jsonError), async (c) => {
  const { code } = c.req.valid("json");
  const userId = await consumeAuthCode(code, "cli_login");
  if (!userId) return c.json({ error: "Invalid or expired code" }, 400);
  const user = await userById(userId);
  if (!user) return c.json({ error: "Account not found" }, 400);
  const token = await createPersonalToken(user.id, "CLI login");
  return c.json({ token: token.token, apiUrl: apiPublicUrl(), user: publicUser(user) });
});

app.use("/*", async (c, next) => {
  const user = await userFromRequest(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  c.set("user", user);
  return next();
});

app.get("/tokens", async (c) => {
  return c.json({ tokens: await listPersonalTokens(currentUser(c).id) });
});

app.post("/tokens", zValidator("json", tokenCreateBody, jsonError), async (c) => {
  const { name } = c.req.valid("json");
  const token = await createPersonalToken(currentUser(c).id, name);
  return c.json(token, 201);
});

app.delete("/tokens/:id", async (c) => {
  const ok = await revokePersonalToken(currentUser(c).id, c.req.param("id"));
  if (!ok) return c.json({ error: "Not found" }, 404);
  return c.json({ ok: true });
});

app.get("/admin/users", async (c) => {
  const user = currentUser(c);
  if (user.role !== "admin") return c.json({ error: "Forbidden" }, 403);
  return c.json({ users: await listUsers() });
});

app.post("/ingest/events", zValidator("json", eventsBatchSchema, jsonError), async (c) => {
  const user = currentUser(c);
  const { events: incoming } = c.req.valid("json");
  let inserted = 0;
  const fresh: EventInput[] = [];
  for (let i = 0; i < incoming.length; i += 1000) {
    const chunk = incoming.slice(i, i + 1000);
    const rows = chunk.map((e) => ({
      userId: user.id,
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
  await draftKeyMeta(user.id, fresh);
  return c.json({ received: incoming.length, inserted });
});

app.get("/config", async (c) => {
  const config = await getConfigData(currentUser(c).id);
  const parsed = configSchema.safeParse(config);
  return c.json(parsed.success ? { ...parsed.data, timezone: timeZoneOf(config) } : { timezone: timeZoneOf(config) });
});

app.put("/config", zValidator("json", configSchema, jsonError), async (c) => {
  const data = c.req.valid("json") as Record<string, unknown>;
  await saveConfigData(currentUser(c).id, data);
  return c.json(data);
});

app.get("/months", async (c) => {
  return c.json({ months: await listMonths(currentUser(c).id) });
});

app.get("/months/:month/report", zValidator("param", monthParam, jsonError), async (c) => {
  const { month } = c.req.valid("param");
  return c.json(await getMonthReport(currentUser(c).id, month));
});

app.get("/months/:month/pending-descriptions", zValidator("param", monthParam, jsonError), async (c) => {
  const { month } = c.req.valid("param");
  return c.json({ month, pending: await pendingDescriptions(currentUser(c).id, month) });
});

app.get("/days/:date/context", async (c) => {
  const date = c.req.param("date");
  const key = c.req.query("key") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !key) return c.json({ error: "Invalid request" }, 400);
  return c.json(await getDayContext(currentUser(c).id, date, key));
});

app.post("/months/:month/lock", zValidator("param", monthParam, jsonError), zValidator("json", lockBody, jsonError), async (c) => {
  const user = currentUser(c);
  const { month } = c.req.valid("param");
  const { invoiceNumber } = c.req.valid("json");
  const existing = await isMonthLocked(user.id, month);
  if (existing) {
    const report = await getMonthReport(user.id, month);
    return c.json(report);
  }
  const report = await lockMonth(user.id, month, invoiceNumber);
  return c.json(report);
});

app.put(
  "/months/:month/shipping",
  zValidator("param", monthParam, jsonError),
  zValidator("json", shippingBody, jsonError),
  async (c) => {
    const user = currentUser(c);
    const { month } = c.req.valid("param");
    const { shippingUsd } = c.req.valid("json");
    if (await isMonthLocked(user.id, month)) return c.json({ error: "Month is locked" }, 409);
    await updateMonthShipping(user.id, month, shippingUsd);
    return c.json(await getMonthReport(user.id, month));
  },
);

app.post("/months/:month/unlock", zValidator("param", monthParam, jsonError), async (c) => {
  const user = currentUser(c);
  const { month } = c.req.valid("param");
  return c.json(await unlockMonth(user.id, month));
});

app.put(
  "/days/:date/entries/:key",
  zValidator("param", dayKeyParam, jsonError),
  zValidator("json", dailyEntryBody, jsonError),
  async (c) => {
    const user = currentUser(c);
    const { date, key } = c.req.valid("param");
    const body = c.req.valid("json");
    if (await isMonthLocked(user.id, date.slice(0, 7))) return c.json({ error: "Month is locked" }, 409);
    const existing = await db
      .select()
      .from(dailyEntries)
      .where(and(eq(dailyEntries.userId, user.id), eq(dailyEntries.date, date), eq(dailyEntries.key, key)))
      .limit(1);
    const row = {
      userId: user.id,
      date,
      key,
      manualMinutes: body.manualMinutes ?? existing[0]?.manualMinutes ?? 0,
      description: body.description ?? existing[0]?.description ?? "",
      updatedAt: new Date(),
    };
    await db
      .insert(dailyEntries)
      .values(row)
      .onConflictDoUpdate({ target: [dailyEntries.userId, dailyEntries.date, dailyEntries.key], set: row });
    return c.json(row);
  },
);

app.put(
  "/months/:month/keys/:key",
  zValidator("param", keyParam.extend({ month: monthSchema }), jsonError),
  zValidator("json", monthKeyBody, jsonError),
  async (c) => {
    const user = currentUser(c);
    const { month, key } = c.req.valid("param");
    const body = c.req.valid("json");
    if (await isMonthLocked(user.id, month)) return c.json({ error: "Month is locked" }, 409);
    const existing = await db
      .select()
      .from(monthKeys)
      .where(and(eq(monthKeys.userId, user.id), eq(monthKeys.month, month), eq(monthKeys.key, key)))
      .limit(1);
    const row = {
      userId: user.id,
      month,
      key,
      notes: body.notes ?? existing[0]?.notes ?? "",
      manualMinutes: body.manualMinutes ?? existing[0]?.manualMinutes ?? 0,
      updatedAt: new Date(),
    };
    await db
      .insert(monthKeys)
      .values(row)
      .onConflictDoUpdate({ target: [monthKeys.userId, monthKeys.month, monthKeys.key], set: row });
    return c.json(row);
  },
);

app.put("/key-meta/:key", zValidator("param", keyParam, jsonError), zValidator("json", keyMetaBody, jsonError), async (c) => {
  const user = currentUser(c);
  const { key } = c.req.valid("param");
  const body = c.req.valid("json");
  const existing = await db
    .select()
    .from(keyMeta)
    .where(and(eq(keyMeta.userId, user.id), eq(keyMeta.key, key)))
    .limit(1);
  const row = {
    userId: user.id,
    key,
    title: body.title ?? existing[0]?.title ?? key,
    description: body.description ?? existing[0]?.description ?? "",
    source: body.source ?? "manual",
    updatedAt: new Date(),
  };
  await db
    .insert(keyMeta)
    .values(row)
    .onConflictDoUpdate({ target: [keyMeta.userId, keyMeta.key], set: row });
  return c.json(row);
});

export type AppType = typeof app;
export { app };
