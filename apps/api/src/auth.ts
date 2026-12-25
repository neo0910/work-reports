import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { sign, verify } from "hono/jwt";
import { db } from "./db.ts";
import { apiTokens, authCodes, oauthAccounts, sessions, users, type UserRow } from "./db/schema.ts";

export const LEGACY_OWNER_ID = "00000000-0000-4000-8000-000000000001";
const LEGACY_OWNER_EMAIL = "legacy-owner@work-reports.local";
const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const AUTH_CODE_TTL_MS = 5 * 60 * 1000;
const STATE_TTL_MS = 10 * 60 * 1000;

export type AuthUser = { id: string; email: string; name: string; role: string; avatarUrl?: string | null };
export type OAuthProvider = "google" | "github";

export function envValue(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : undefined;
}

export function apiPublicUrl(): string {
  return (envValue("API_PUBLIC_URL") ?? "http://localhost:3000").replace(/\/+$/, "");
}

export function webAppUrl(): string {
  return (envValue("WEB_APP_URL") ?? "http://localhost:5173/work-reports").replace(/\/+$/, "");
}

function authSecret(): string {
  const secret = envValue("AUTH_JWT_SECRET");
  if (!secret) throw new Error("AUTH_JWT_SECRET is not configured");
  return secret;
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function ownerEmail(): string | undefined {
  const value = envValue("OWNER_EMAIL");
  return value ? normalizeEmail(value) : undefined;
}

function allowlistEntries(): string[] {
  const raw = envValue("AUTH_ALLOWLIST") ?? "";
  return raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

function ownerGithubLogin(): string | undefined {
  const explicit = envValue("OWNER_GITHUB_LOGIN");
  if (explicit) return explicit.toLowerCase();
  const githubEntries = allowlistEntries().filter((entry) => entry.startsWith("github:"));
  if (githubEntries.length === 1) return githubEntries[0]!.slice("github:".length);
  return undefined;
}

export function isOwnerIdentity(provider: OAuthProvider, email: string, login: string): boolean {
  const owner = ownerEmail();
  if (owner && normalizeEmail(email) === owner) return true;
  if (provider === "github") {
    const ownerLogin = ownerGithubLogin();
    if (ownerLogin && login.toLowerCase() === ownerLogin) return true;
  }
  return false;
}

export function isAllowedIdentity(provider: OAuthProvider, email: string, login: string): boolean {
  if (isOwnerIdentity(provider, email, login)) return true;
  const entries = allowlistEntries();
  const normalizedEmail = normalizeEmail(email);
  const normalizedLogin = login.toLowerCase();
  return entries.some((entry) => {
    const sep = entry.indexOf(":");
    if (sep < 0) return false;
    const entryProvider = entry.slice(0, sep);
    const value = entry.slice(sep + 1);
    if (entryProvider !== provider) return false;
    return value === normalizedEmail || (provider === "github" && value === normalizedLogin);
  });
}

export async function ensureLegacyOwner(): Promise<UserRow> {
  const [legacy] = await db.select().from(users).where(eq(users.id, LEGACY_OWNER_ID)).limit(1);
  if (!legacy) throw new Error("Legacy owner is missing; run database migrations");
  const owner = ownerEmail();
  if (!owner || legacy.email !== LEGACY_OWNER_EMAIL) return legacy;
  const [existing] = await db.select().from(users).where(eq(users.email, owner)).limit(1);
  if (existing) return existing;
  const [updated] = await db
    .update(users)
    .set({ email: owner, updatedAt: new Date() })
    .where(eq(users.id, LEGACY_OWNER_ID))
    .returning();
  return updated ?? legacy;
}

function toAuthUser(row: UserRow): AuthUser {
  return { id: row.id, email: row.email, name: row.name, role: row.role, avatarUrl: row.avatarUrl };
}

export function publicUser(user: AuthUser) {
  return { id: user.id, email: user.email, name: user.name, role: user.role, avatarUrl: user.avatarUrl ?? null };
}

export async function findOrCreateOAuthUser(input: {
  provider: OAuthProvider;
  providerAccountId: string;
  email: string;
  name: string;
  login: string;
  avatarUrl?: string | null;
}): Promise<AuthUser> {
  const legacy = await ensureLegacyOwner();
  const email = normalizeEmail(input.email);
  const login = input.login ?? "";

  const [linked] = await db
    .select()
    .from(oauthAccounts)
    .where(and(eq(oauthAccounts.provider, input.provider), eq(oauthAccounts.providerAccountId, input.providerAccountId)))
    .limit(1);
  if (linked) {
    const [row] = await db.select().from(users).where(eq(users.id, linked.userId)).limit(1);
    if (row) {
      if (row.email !== email || row.name !== input.name || row.avatarUrl !== (input.avatarUrl ?? null)) {
        await db.update(users).set({ email: row.role === "admin" ? row.email : email, name: input.name, avatarUrl: input.avatarUrl ?? null, updatedAt: new Date() }).where(eq(users.id, row.id));
      }
      await db.update(oauthAccounts).set({ email, login }).where(eq(oauthAccounts.id, linked.id));
      return toAuthUser(row);
    }
  }

  let userRow: UserRow | undefined;
  if (isOwnerIdentity(input.provider, email, login)) {
    userRow = legacy;
    const updates: Partial<Pick<UserRow, "name" | "avatarUrl" | "email">> = { name: input.name || legacy.name, avatarUrl: input.avatarUrl ?? legacy.avatarUrl };
    const owner = ownerEmail();
    if (owner && legacy.email === LEGACY_OWNER_EMAIL) updates.email = owner;
    await db.update(users).set({ ...updates, updatedAt: new Date() }).where(eq(users.id, legacy.id));
  } else {
    const [byEmail] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (byEmail) {
      userRow = byEmail;
      await db.update(users).set({ name: input.name || byEmail.name, avatarUrl: input.avatarUrl ?? byEmail.avatarUrl, updatedAt: new Date() }).where(eq(users.id, byEmail.id));
    } else {
      const [created] = await db
        .insert(users)
        .values({ email, name: input.name, avatarUrl: input.avatarUrl ?? null, role: "user" })
        .returning();
      userRow = created!;
    }
  }

  await db
    .insert(oauthAccounts)
    .values({ userId: userRow.id, provider: input.provider, providerAccountId: input.providerAccountId, email, login })
    .onConflictDoUpdate({
      target: [oauthAccounts.provider, oauthAccounts.providerAccountId],
      set: { userId: userRow.id, email, login },
    });
  return toAuthUser(userRow);
}

type OAuthState = { n: string; mode: "spa" | "cli"; redirectUri?: string; clientState?: string; exp: number };

export function createOAuthState(mode: OAuthState["mode"], redirectUri?: string, clientState?: string): { state: string; nonce: string } {
  const nonce = randomToken(24);
  const payload: OAuthState = { n: nonce, mode, redirectUri, clientState, exp: Date.now() + STATE_TTL_MS };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", authSecret()).update(encoded).digest("base64url");
  return { state: `${encoded}.${signature}`, nonce };
}

export function verifyOAuthState(state: string, nonce: string): OAuthState | null {
  const [encoded, signature] = state.split(".");
  if (!encoded || !signature) return null;
  const expected = createHmac("sha256", authSecret()).update(encoded).digest("base64url");
  if (!safeEqual(signature, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as OAuthState;
    if (!payload || typeof payload.n !== "string" || typeof payload.exp !== "number") return null;
    if (payload.exp < Date.now()) return null;
    if (!safeEqual(payload.n, nonce)) return null;
    if (payload.mode !== "spa" && payload.mode !== "cli") return null;
    return payload;
  } catch {
    return null;
  }
}

export function isLoopbackRedirect(uri: string): boolean {
  try {
    const url = new URL(uri);
    if (url.protocol !== "http:") return false;
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") return false;
    return url.pathname === "/callback";
  } catch {
    return false;
  }
}

export function providerAuthorizationUrl(provider: OAuthProvider, state: string): string {
  const redirectUri = `${apiPublicUrl()}/api/auth/${provider}/callback`;
  if (provider === "google") {
    const clientId = envValue("GOOGLE_CLIENT_ID");
    if (!clientId) throw new Error("GOOGLE_CLIENT_ID is not configured");
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("state", state);
    url.searchParams.set("prompt", "select_account");
    return url.toString();
  }
  const clientId = envValue("GITHUB_CLIENT_ID");
  if (!clientId) throw new Error("GITHUB_CLIENT_ID is not configured");
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", "read:user user:email");
  url.searchParams.set("state", state);
  return url.toString();
}

export async function exchangeOAuthCode(
  provider: OAuthProvider,
  code: string,
): Promise<{ providerAccountId: string; email: string; name: string; login: string; avatarUrl?: string | null }> {
  const redirectUri = `${apiPublicUrl()}/api/auth/${provider}/callback`;
  if (provider === "google") {
    const clientId = envValue("GOOGLE_CLIENT_ID");
    const clientSecret = envValue("GOOGLE_CLIENT_SECRET");
    if (!clientId || !clientSecret) throw new Error("Google OAuth is not configured");
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri, grant_type: "authorization_code" }),
    });
    if (!tokenResponse.ok) throw new Error(`Google token exchange failed (${tokenResponse.status})`);
    const token = (await tokenResponse.json()) as { access_token?: string };
    if (!token.access_token) throw new Error("Google token exchange returned no access token");
    const infoResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${token.access_token}` },
    });
    if (!infoResponse.ok) throw new Error(`Google userinfo failed (${infoResponse.status})`);
    const info = (await infoResponse.json()) as { sub: string; email?: string; email_verified?: boolean; name?: string; picture?: string };
    if (!info.email || info.email_verified !== true) throw new Error("Google account has no verified email");
    return { providerAccountId: info.sub, email: info.email, name: info.name ?? info.email, login: info.email, avatarUrl: info.picture ?? null };
  }
  const clientId = envValue("GITHUB_CLIENT_ID");
  const clientSecret = envValue("GITHUB_CLIENT_SECRET");
  if (!clientId || !clientSecret) throw new Error("GitHub OAuth is not configured");
  const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri }),
  });
  if (!tokenResponse.ok) throw new Error(`GitHub token exchange failed (${tokenResponse.status})`);
  const token = (await tokenResponse.json()) as { access_token?: string; error?: string };
  if (!token.access_token) throw new Error(`GitHub token exchange failed: ${token.error ?? "no access token"}`);
  const headers = { authorization: `Bearer ${token.access_token}`, accept: "application/vnd.github+json", "user-agent": "work-reports" };
  const userResponse = await fetch("https://api.github.com/user", { headers });
  if (!userResponse.ok) throw new Error(`GitHub user request failed (${userResponse.status})`);
  const gh = (await userResponse.json()) as { id: number; login: string; name?: string | null; email?: string | null; avatar_url?: string };
  let email = gh.email ?? "";
  if (!email) {
    const emailsResponse = await fetch("https://api.github.com/user/emails", { headers });
    if (emailsResponse.ok) {
      const emails = (await emailsResponse.json()) as { email: string; primary: boolean; verified: boolean }[];
      const verified = emails.find((item) => item.primary && item.verified) ?? emails.find((item) => item.verified);
      email = verified?.email ?? "";
    }
  }
  if (!email) email = `${gh.login}@users.noreply.github.com`;
  return {
    providerAccountId: String(gh.id),
    email,
    name: gh.name || gh.login,
    login: gh.login,
    avatarUrl: gh.avatar_url ?? null,
  };
}

export async function createAuthCode(userId: string, purpose: "spa_exchange" | "cli_login"): Promise<string> {
  const code = randomToken(32);
  await db.insert(authCodes).values({
    codeHash: sha256(code),
    userId,
    purpose,
    expiresAt: new Date(Date.now() + AUTH_CODE_TTL_MS),
  });
  return code;
}

export async function consumeAuthCode(code: string, purpose: "spa_exchange" | "cli_login"): Promise<string | null> {
  const hash = sha256(code);
  const [row] = await db.select().from(authCodes).where(eq(authCodes.codeHash, hash)).limit(1);
  if (!row || row.purpose !== purpose || row.usedAt || row.expiresAt.getTime() < Date.now()) return null;
  const now = new Date();
  const updated = await db
    .update(authCodes)
    .set({ usedAt: now })
    .where(and(eq(authCodes.id, row.id), isNull(authCodes.usedAt)))
    .returning({ id: authCodes.id });
  return updated.length > 0 ? row.userId : null;
}

export async function issueAccessToken(user: AuthUser): Promise<{ accessToken: string; expiresIn: number }> {
  const exp = Math.floor(Date.now() / 1000) + ACCESS_TTL_SECONDS;
  const accessToken = await sign({ sub: user.id, role: user.role, exp }, authSecret(), "HS256");
  return { accessToken, expiresIn: ACCESS_TTL_SECONDS };
}

export async function verifyAccessToken(token: string): Promise<{ sub: string; role: string } | null> {
  try {
    const payload = (await verify(token, authSecret(), "HS256")) as { sub?: unknown; role?: unknown; exp?: unknown };
    if (typeof payload.sub !== "string") return null;
    return { sub: payload.sub, role: typeof payload.role === "string" ? payload.role : "user" };
  } catch {
    return null;
  }
}

export async function createSession(userId: string): Promise<string> {
  const refreshToken = randomToken(48);
  await db.insert(sessions).values({
    userId,
    refreshTokenHash: sha256(refreshToken),
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
  });
  return refreshToken;
}

export async function rotateSession(refreshToken: string): Promise<{ userId: string; refreshToken: string } | null> {
  const hash = sha256(refreshToken);
  const [row] = await db.select().from(sessions).where(eq(sessions.refreshTokenHash, hash)).limit(1);
  if (!row || row.revokedAt || row.expiresAt.getTime() < Date.now()) return null;
  const next = randomToken(48);
  const now = new Date();
  const updated = await db
    .update(sessions)
    .set({ refreshTokenHash: sha256(next), expiresAt: new Date(Date.now() + REFRESH_TTL_MS), lastUsedAt: now })
    .where(eq(sessions.id, row.id))
    .returning({ id: sessions.id });
  if (updated.length === 0) return null;
  return { userId: row.userId, refreshToken: next };
}

export async function revokeSession(refreshToken: string): Promise<void> {
  if (!refreshToken) return;
  await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.refreshTokenHash, sha256(refreshToken)));
}

export async function createPersonalToken(userId: string, name: string): Promise<{ id: string; name: string; token: string; tokenPrefix: string; createdAt: Date }> {
  const prefix = randomBytes(4).toString("hex");
  const token = `wr_pat_${prefix}_${randomToken(32)}`;
  const [row] = await db
    .insert(apiTokens)
    .values({ userId, name: name.trim() || "CLI token", tokenPrefix: prefix, tokenHash: sha256(token) })
    .returning();
  return { id: row!.id, name: row!.name, token, tokenPrefix: prefix, createdAt: row!.createdAt };
}

export async function listPersonalTokens(userId: string) {
  const rows = await db.select().from(apiTokens).where(eq(apiTokens.userId, userId));
  return rows
    .filter((row) => !row.revokedAt)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((row) => ({ id: row.id, name: row.name, tokenPrefix: row.tokenPrefix, createdAt: row.createdAt, lastUsedAt: row.lastUsedAt }));
}

export async function revokePersonalToken(userId: string, id: string): Promise<boolean> {
  const updated = await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt)))
    .returning({ id: apiTokens.id });
  return updated.length > 0;
}

export async function userById(id: string): Promise<AuthUser | null> {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return row ? toAuthUser(row) : null;
}

export async function authenticateBearer(token: string): Promise<AuthUser | null> {
  if (!token) return null;
  const adminToken = envValue("API_TOKEN");
  if (adminToken && safeEqual(token, adminToken)) {
    const owner = await ensureLegacyOwner();
    return toAuthUser(owner);
  }
  if (token.startsWith("wr_pat_")) {
    const [row] = await db.select().from(apiTokens).where(eq(apiTokens.tokenHash, sha256(token))).limit(1);
    if (!row || row.revokedAt) return null;
    const user = await userById(row.userId);
    if (!user) return null;
    void db.update(apiTokens).set({ lastUsedAt: new Date() }).where(eq(apiTokens.id, row.id));
    return user;
  }
  const payload = await verifyAccessToken(token);
  if (!payload) return null;
  return userById(payload.sub);
}

export async function listUsers() {
  const rows = await db.select().from(users);
  return rows
    .map((row) => ({ ...publicUser(toAuthUser(row)), createdAt: row.createdAt }))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}
