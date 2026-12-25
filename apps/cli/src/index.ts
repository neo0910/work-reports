import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  checkHealth,
  defaultReporterDir,
  defaultStatePath,
  fileStatuses,
  sync,
} from "./sync.ts";

const USAGE = `Usage: work-reports-sync <command> [options]

Commands:
  sync      Send new events from ~/.work-reporter/events-YYYY-MM.jsonl to the API
  status    Show sync cursor, pending bytes and API health

Options:
  --dir <path>         Reporter directory (default: $WORK_REPORTER_DIR or ~/.work-reporter)
  --state <path>       Sync state file (default: <dir>/sync-state.json)
  --url <url>          API base URL (default: $API_URL or http://localhost:3000)
  --token <token>      API bearer token (default: $API_TOKEN)
  --month <YYYY-MM>    Only process events-YYYY-MM.jsonl
  --batch-size <n>     Events per request (default: 500, max: 5000)
  --max-retries <n>    Retries per batch on network/5xx errors (default: 5)
  --dry-run            Count pending events without sending them
  --json               Print machine-readable JSON (status)
  -h, --help           Show this help

Environment: API_URL, API_TOKEN (also read from apps/cli/.env and apps/api/.env).
`;

function loadApiEnv(): void {
  for (const url of [new URL("../.env", import.meta.url), new URL("../../api/.env", import.meta.url)]) {
    const path = fileURLToPath(url);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
      if (!match) continue;
      const key = match[1]!;
      if (key !== "API_URL" && key !== "API_TOKEN") continue;
      if (process.env[key] !== undefined) continue;
      let value = match[2]!.trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      process.env[key] = value;
    }
  }
}

type Args = {
  command: string;
  dir: string;
  state: string;
  url: string;
  token: string;
  month?: string;
  batchSize: number;
  maxRetries: number;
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
  const valueFlags = new Set(["dir", "state", "url", "token", "month", "batch-size", "max-retries"]);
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
      const name = (eq >= 0 ? arg.slice(2, eq) : arg.slice(2));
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
  return {
    command,
    dir,
    state: values.get("state") ?? defaultStatePath(dir),
    url: (values.get("url") ?? process.env.API_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
    token: values.get("token") ?? process.env.API_TOKEN ?? "",
    month,
    batchSize,
    maxRetries,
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

async function runStatus(args: Args): Promise<number> {
  const files = fileStatuses(args.dir, args.state, args.month);
  const health = await checkHealth(args.url);
  if (args.json) {
    console.log(JSON.stringify({ dir: args.dir, state: args.state, apiUrl: args.url, api: health, tokenConfigured: !!args.token, files }, null, 2));
    return 0;
  }
  console.log(`Dir:   ${args.dir}`);
  console.log(`State: ${args.state}`);
  console.log(`API:   ${args.url} (${health.ok ? "ok" : `unreachable: ${health.error}`})`);
  console.log(`Token: ${args.token ? "configured" : "missing"}`);
  if (files.length === 0) {
    console.log(args.month ? `No events-${args.month}.jsonl in ${args.dir}.` : `No event files in ${args.dir}.`);
    return 0;
  }
  for (const f of files) {
    const pending = f.pendingBytes === 0 ? "up to date" : `${formatBytes(f.pendingBytes)} pending, ${f.pendingCompleteLines} complete lines`;
    console.log(
      `${f.file}: ${formatBytes(f.syncedBytes)} / ${formatBytes(f.size)} synced (${pending}), last sync ${f.lastSyncedAt ?? "never"}`,
    );
  }
  return 0;
}

async function runSync(args: Args): Promise<number> {
  if (!args.token) {
    console.error("error: API_TOKEN is missing (set it in the environment or apps/cli/.env)");
    return 2;
  }
  const result = await sync({
    dir: args.dir,
    statePath: args.state,
    apiUrl: args.url,
    apiToken: args.token,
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

loadApiEnv();
const args = parseArgs(process.argv.slice(2));
if (args.help || args.command === "help" || !args.command) {
  console.log(USAGE);
  process.exit(args.help ? 0 : 2);
}
if (args.command === "status") {
  process.exit(await runStatus(args));
} else if (args.command === "sync") {
  process.exit(await runSync(args));
} else {
  fail(`unknown command: ${args.command} (try --help)`);
}
