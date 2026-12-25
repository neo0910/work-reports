import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { saveConfig, type StoredUser } from "./config.ts";

export type LoginResult = { token: string; user: StoredUser; apiUrl: string };

function openBrowser(url: string): void {
  const command = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  try {
    const child = spawn(command, args, { stdio: "ignore", detached: true });
    child.on("error", () => {});
    child.unref();
  } catch {}
}

export async function fetchMe(apiUrl: string, token: string): Promise<StoredUser> {
  const response = await fetch(`${apiUrl}/api/auth/me`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`token rejected (HTTP ${response.status})`);
  const body = (await response.json()) as { user?: StoredUser };
  if (!body.user) throw new Error("API returned no user");
  return body.user;
}

export async function loginWithToken(apiUrl: string, token: string): Promise<LoginResult> {
  const user = await fetchMe(apiUrl, token);
  saveConfig({ apiUrl, token, user });
  return { apiUrl, token, user };
}

export async function loginWithBrowser(apiUrl: string, provider: "google" | "github", log: (line: string) => void): Promise<LoginResult> {
  const state = randomBytes(24).toString("base64url");
  const result = await new Promise<{ code: string; state: string }>((resolve, reject) => {
    const server = createServer((req, res) => {
      try {
        const url = new URL(req.url ?? "/", "http://127.0.0.1");
        if (url.pathname !== "/callback") {
          res.writeHead(404);
          res.end("Not found");
          return;
        }
        const error = url.searchParams.get("error");
        const code = url.searchParams.get("code");
        const returnedState = url.searchParams.get("state");
        if (error || !code || returnedState !== state) {
          res.writeHead(400, { "content-type": "text/html; charset=utf-8" });
          res.end("<h1>Work Reports login failed</h1><p>You can close this tab and try again in the terminal.</p>");
          reject(new Error(error ?? "login was cancelled or state mismatch"));
          return;
        }
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end("<h1>Work Reports login complete</h1><p>You can close this tab and return to the terminal.</p>");
        server.close();
        resolve({ code, state: returnedState });
      } catch (err) {
        res.writeHead(500);
        res.end("Login error");
        reject(err);
      }
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("could not bind local login server"));
        return;
      }
      const redirectUri = `http://127.0.0.1:${address.port}/callback`;
      const startUrl = `${apiUrl}/api/auth/cli/start?provider=${provider}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}`;
      log(`Opening browser for ${provider} login...`);
      log(`If the browser does not open, visit: ${startUrl}`);
      openBrowser(startUrl);
      const timer = setTimeout(() => {
        server.close();
        reject(new Error("login timed out"));
      }, 5 * 60 * 1000);
      timer.unref?.();
    });
    const close = () => server.close();
    server.on("close", close);
  });

  const response = await fetch(`${apiUrl}/api/auth/cli/exchange`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: result.code }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`code exchange failed (HTTP ${response.status}): ${text.slice(0, 200)}`);
  }
  const body = (await response.json()) as { token: string; apiUrl: string; user: StoredUser };
  saveConfig({ apiUrl: body.apiUrl ?? apiUrl, token: body.token, user: body.user });
  return { token: body.token, user: body.user, apiUrl: body.apiUrl ?? apiUrl };
}
