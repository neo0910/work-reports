#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { accountStatePath, clearToken, configPath, defaultApiUrl, loadConfig } from "./config.ts";
import { handleStdinHook } from "./hook.ts";
import { parseAgents, runInit } from "./init.ts";
import { fetchMe, loginWithBrowser, loginWithToken } from "./login.ts";
import { runMcpServer } from "./mcp.ts";
import { checkHealth, defaultReporterDir, defaultStatePath, fileStatuses, sync } from "./sync.ts";

const USAGE = `Usage: work-reports <command> [options]

Commands:
  login       Sign in through the browser (Google or GitHub) and store a personal token
  logout      Remove the stored token
  init        Install event hooks and local MCP config for Claude Code and/or OpenCode
  sync        Send new events from ~/.work-reporter/events-YYYY-MM.jsonl to the API
  status      Show login state, sync cursor, pending bytes and API health
  mcp         Run the local stdio MCP server for agents
  hook        Internal stdin hook handler used by the installed hook script

Options:
  --api-url <url> / --url <url>   API base URL (default: stored config or $WORK_REPORTS_API_URL or http://localhost:3000)
  --token <token>                 Personal API token (login --token for headless use; sync override)
  --provider <google|github>      OAuth provider for browser login (default: google)
  --agent <list>                  init: claude,opencode or all (default: all)
  --dir <path>                    Reporter directory (default: $WORK_REPORTER_DIR or ~/.work-reporter)
  --state <path>                  Sync state file (default: per-account file under ~/.config/work-reports/state)
  --month <YYYY-MM>               sync/status: only process events-YYYY-MM.jsonl
  --batch-size <n>                Events per request (default: 500, max: 5000)
  --max-retries <n>               Retries per batch on network/5xx errors (default: 5)
  --dry-run                       Count pending events or preview init without changing files
  --json                          Print machine-readable JSON (status)
  -h, --help                      Show this help
`;

function loadLegacyEnv(): void {
  const candidates: string[] = [];
  try {
    candidates.push(fileURLToPath(new URL("../.env", import.meta.url)));
    candidates.push(fileURLToPath(new URL("../../api/.env", import.meta.url)));
  } catch {}
  for (const path of candidates) {
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
      if (!match) continue;
      const key = match[1]!;
      if (key !== "API_URL" && key !== "API_TOKEN") continue;
      if (process.env[key] !== undefined) continue;
      let value = match[2]!.trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      process.env[key] = value;
    }
  }
}

type Args = {
  command: string;
  dir: string;
  state?: string;
  url?: string;
  token?: string;
  month?: string;
  batchSize: number;
  maxRetries: number;
  agent?: string;
  provider: string;
  dryRun: boolean;
  json: boolean;
  help: boolean;
};

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(2);
}

function parseArgs(argv: string[]): Args {
  let command = "";
  const values = new Map<string, string>();
  let dryRun = false;
  let json = false;
  let help = false;
  const valueFlags = new Set(["dir", "state", "url", "api-url", "token", "month", "batch-size", "max-retries", "agent", "provider"]);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "-h" || arg === "--help") {
      help = true;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--json") {
      json = true;
    } else if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      const name = eq >= 0 ? arg.slice(2, eq) : arg.slice(2);
      if (!valueFlags.has(name)) fail(`unknown option: --${name}`);
      const value = eq >= 0 ? arg.slice(eq + 1) : argv[++i];
      if (value === undefined) fail(`missing value for --${name}`);
      values.set(name, value);
    } else if (!command) {
      command = arg;
    } else {
      fail(`unexpected argument: ${arg}`);
    }
  }
  const dir = values.get("dir") ?? defaultReporterDir();
  const batchSize = Number(values.get("batch-size") ?? 500);
  const maxRetries = Number(values.get("max-retries") ?? 5);
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 5000) fail("--batch-size must be an integer between 1 and 5000");
  if (!Number.isInteger(maxRetries) || maxRetries < 0) fail("--max-retries must be a non-negative integer");
  const month = values.get("month");
  if (month !== undefined && !/^\d{4}-\d{2}$/.test(month)) fail("--month must be YYYY-MM");
  const provider = values.get("provider") ?? "google";
  if (provider !== "google" && provider !== "github") fail("--provider must be google or github");
  return {
    command,
    dir,
    state: values.get("state"),
    url: (values.get("url") ?? values.get("api-url"))?.replace(/\/+$/, ""),
    token: values.get("token"),
    month,
    batchSize,
    maxRetries,
    agent: values.get("agent"),
    provider,
    dryRun,
    json,
    help,
  };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

type Resolved = { apiUrl: string; token: string; userId: string; user?: { id: string; email: string; name?: string; role?: string }; statePath: string };

async function resolveRuntime(args: Args, needUser: boolean): Promise<Resolved> {
  const config = loadConfig();
  const apiUrl = (args.url ?? config.apiUrl ?? defaultApiUrl()).replace(/\/+$/, "");
  const token = args.token ?? config.token ?? process.env.API_TOKEN ?? "";
  let user = config.user;
  if (token && (!user || token !== config.token)) {
    try {
      user = await fetchMe(apiUrl, token);
    } catch {
      if (needUser) throw new Error("API token is missing or rejected; run `work-reports login`");
    }
  }
  const statePath = args.state ?? (user ? accountStatePath(apiUrl, user.id) : defaultStatePath(args.dir));
  return { apiUrl, token, userId: user?.id ?? "anonymous", user, statePath };
}

async function runStatus(args: Args): Promise<number> {
  const runtime = await resolveRuntime(args, false);
  const files = fileStatuses(args.dir, runtime.statePath, args.month);
  const health = await checkHealth(runtime.apiUrl);
  let auth: { ok: boolean; error?: string } = { ok: false, error: "missing token" };
  if (runtime.token) {
    try {
      runtime.user = await fetchMe(runtime.apiUrl, runtime.token);
      auth = { ok: true };
    } catch (error) {
      auth = { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }
  if (args.json) {
    console.log(
      JSON.stringify(
        {
          dir: args.dir,
          state: runtime.statePath,
          config: configPath(),
          apiUrl: runtime.apiUrl,
          api: health,
          tokenConfigured: !!runtime.token,
          auth,
          user: runtime.user ?? null,
          files,
        },
        null,
        2,
      ),
    );
    return 0;
  }
  console.log(`Config: ${configPath()}`);
  console.log(`Dir:    ${args.dir}`);
  console.log(`State:  ${runtime.statePath}`);
  console.log(`API:    ${runtime.apiUrl} (${health.ok ? "ok" : `unreachable: ${health.error}`})`);
  console.log(`User:   ${runtime.user ? `${runtime.user.email} (${runtime.user.id})` : "not logged in"}`);
  console.log(`Auth:   ${auth.ok ? "ok" : `not authenticated: ${auth.error}`}`);
  if (files.length === 0) {
    console.log(args.month ? `No events-${args.month}.jsonl in ${args.dir}.` : `No event files in ${args.dir}.`);
    return 0;
  }
  for (const f of files) {
    const pending = f.pendingBytes === 0 ? "up to date" : `${formatBytes(f.pendingBytes)} pending, ${f.pendingCompleteLines} complete lines`;
    console.log(`${f.file}: ${formatBytes(f.syncedBytes)} / ${formatBytes(f.size)} synced (${pending}), last sync ${f.lastSyncedAt ?? "never"}`);
  }
  return 0;
}

async function runSync(args: Args): Promise<number> {
  let runtime: Resolved;
  try {
    runtime = await resolveRuntime(args, true);
  } catch (error) {
    console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
  if (!runtime.token) {
    console.error("error: not logged in; run `work-reports login` first");
    return 2;
  }
  const result = await sync({
    dir: args.dir,
    statePath: runtime.statePath,
    apiUrl: runtime.apiUrl,
    apiToken: runtime.token,
    batchSize: args.batchSize,
    maxRetries: args.maxRetries,
    month: args.month,
    dryRun: args.dryRun,
  });
  if (result.results.length === 0) {
    console.log(args.month ? `No events-${args.month}.jsonl in ${args.dir}.` : `No event files in ${args.dir}.`);
  } else if (!args.dryRun) {
    console.log(`Done: ${result.totalEvents} events processed, ${result.totalInserted} inserted.`);
  }
  return result.ok ? 0 : 1;
}

async function runLogin(args: Args): Promise<number> {
  const apiUrl = (args.url ?? defaultApiUrl()).replace(/\/+$/, "");
  try {
    if (args.token) {
      const result = await loginWithToken(apiUrl, args.token);
      console.log(`Logged in as ${result.user.email} (${result.apiUrl}).`);
      return 0;
    }
    const result = await loginWithBrowser(apiUrl, args.provider as "google" | "github", (line) => console.log(line));
    console.log(`Logged in as ${result.user.email} (${result.apiUrl}).`);
    return 0;
  } catch (error) {
    console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

function runLogout(): number {
  clearToken();
  console.log("Logged out.");
  return 0;
}

function runInitCommand(args: Args): number {
  try {
    const agents = parseAgents(args.agent);
    for (const line of runInit({ agents, dryRun: args.dryRun })) console.log(line);
    return 0;
  } catch (error) {
    console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}

loadLegacyEnv();
const args = parseArgs(process.argv.slice(2));
if (args.help || args.command === "help" || !args.command) {
  console.log(USAGE);
  process.exit(args.help ? 0 : 2);
}

try {
  if (args.command === "login") process.exit(await runLogin(args));
  if (args.command === "logout") process.exit(runLogout());
  if (args.command === "init") process.exit(runInitCommand(args));
  if (args.command === "status") process.exit(await runStatus(args));
  if (args.command === "sync") process.exit(await runSync(args));
  if (args.command === "mcp") {
    await runMcpServer();
  } else if (args.command === "hook") {
    await handleStdinHook();
    process.exit(0);
  } else {
    fail(`unknown command: ${args.command} (try --help)`);
  }
} catch (error) {
  console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
