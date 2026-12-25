import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";

const SECRET =
  /\b(?:sk|pk|rk|ghp|gho|ghs|github_pat|xox[abprs]|lin_api|AKIA)[-_A-Za-z0-9]{8,}|\beyJ[-_A-Za-z0-9.]{20,}|\b(?:password|passwd|token|secret|api[-_ ]?key)\b\s*[:=]\s*\S+|\b[A-Za-z0-9_+=-]{32,}\b/gi;
const INTERESTING_CMD = /^\s*(gh\s+(pr|issue)|git\s+(checkout|switch|commit|push|merge))\b/;

export function snippet(text: unknown): string | undefined {
  if (typeof text !== "string") return undefined;
  const clean = text.replace(SECRET, "[hidden]").replace(/\s+/g, " ").trim();
  return clean ? Array.from(clean).slice(0, 200).join("") : undefined;
}

function repoName(commonDir: string): string {
  const base = basename(commonDir);
  return base === ".git" ? basename(dirname(commonDir)) : base.replace(/\.git$/, "");
}

export function gitInfo(cwd: string): { root: string | null; repo: string | null; branch: string | null } {
  try {
    const out = execFileSync("git", ["rev-parse", "--show-toplevel", "--git-common-dir", "--abbrev-ref", "HEAD"], {
      cwd,
      timeout: 800,
      stdio: ["ignore", "pipe", "ignore"],
      encoding: "utf8",
    });
    const [root, common, branch] = out.trim().split("\n");
    return { root: root ?? null, repo: common ? repoName(resolve(cwd, common)) : null, branch: branch ?? null };
  } catch {
    return { root: null, repo: null, branch: null };
  }
}

export function reporterDir(): string {
  return process.env.WORK_REPORTER_DIR ?? join(homedir(), ".work-reporter");
}

export function mapHookInput(input: Record<string, unknown>): Record<string, unknown> {
  const cwd = typeof input.cwd === "string" && input.cwd ? input.cwd : process.cwd();
  const { root, repo, branch } = gitInfo(cwd);
  const ti = (input.tool_input ?? {}) as Record<string, unknown>;
  let file: string | undefined;
  if (typeof ti.file_path === "string") file = root && isAbsolute(ti.file_path) ? relative(root, ti.file_path) : ti.file_path;
  const cmd = typeof ti.command === "string" && INTERESTING_CMD.test(ti.command) ? ti.command.slice(0, 100) : undefined;
  const raw = input.hook_event_name ?? input.ev;
  const evMap: Record<string, string> = {
    SessionStart: "SessionStart",
    SessionEnd: "SessionEnd",
    UserPromptSubmit: "UserPromptSubmit",
    PreToolUse: "PreToolUse",
    PostToolUse: "PostToolUse",
    PostToolUseFailure: "PostToolUseFailure",
    Stop: "Stop",
    Notification: "Notification",
  };
  const ev = typeof raw === "string" ? evMap[raw] ?? raw : undefined;
  return {
    t: Date.now(),
    ev,
    sid: input.session_id ?? input.sid,
    cwd,
    repo,
    branch,
    tool: input.tool_name ?? input.tool,
    file,
    cmd,
    prompt: ev === "UserPromptSubmit" ? snippet(input.prompt) : undefined,
  };
}

export function appendHookRecord(record: Record<string, unknown>): void {
  const now = new Date();
  const dir = reporterDir();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const clean = Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined && value !== null && value !== ""));
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, `events-${month}.jsonl`), `${JSON.stringify(clean)}\n`);
}

export async function handleStdinHook(): Promise<void> {
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
    const input = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
    if (!input || typeof input !== "object") return;
    appendHookRecord(mapHookInput(input));
  } catch {
  }
}

export const HOOK_SCRIPT = `import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { basename, dirname, join, relative, isAbsolute, resolve } from "node:path";

const dir = process.env.WORK_REPORTER_DIR ?? join(homedir(), ".work-reporter");
const SECRET = /\\b(?:sk|pk|rk|ghp|gho|ghs|github_pat|xox[abprs]|lin_api|AKIA)[-_A-Za-z0-9]{8,}|\\beyJ[-_A-Za-z0-9.]{20,}|\\b(?:password|passwd|token|secret|api[-_ ]?key)\\b\\s*[:=]\\s*\\S+|\\b[A-Za-z0-9_+=-]{32,}\\b/gi;
const INTERESTING_CMD = /^\\s*(gh\\s+(pr|issue)|git\\s+(checkout|switch|commit|push|merge))\\b/;

function repoName(commonDir) {
  const base = basename(commonDir);
  return base === ".git" ? basename(dirname(commonDir)) : base.replace(/\\.git$/, "");
}
function git(cwd) {
  try {
    const out = execFileSync("git", ["rev-parse", "--show-toplevel", "--git-common-dir", "--abbrev-ref", "HEAD"], { cwd, timeout: 800, stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" });
    const [root, common, branch] = out.trim().split("\\n");
    return { root: root ?? null, repo: common ? repoName(resolve(cwd, common)) : null, branch: branch ?? null };
  } catch { return { root: null, repo: null, branch: null }; }
}
function snippet(text) {
  if (typeof text !== "string") return undefined;
  const clean = text.replace(SECRET, "[hidden]").replace(/\\s+/g, " ").trim();
  return clean ? Array.from(clean).slice(0, 200).join("") : undefined;
}
function monthFile(d) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return join(dir, "events-" + d.getFullYear() + "-" + m + ".jsonl");
}
try {
  const input = JSON.parse(readFileSync(0, "utf8"));
  const cwd = input.cwd ?? process.cwd();
  const { root, repo, branch } = git(cwd);
  const ti = input.tool_input ?? {};
  let file;
  if (typeof ti.file_path === "string") file = root && isAbsolute(ti.file_path) ? relative(root, ti.file_path) : ti.file_path;
  const cmd = typeof ti.command === "string" && INTERESTING_CMD.test(ti.command) ? ti.command.slice(0, 100) : undefined;
  const now = new Date();
  const record = {
    t: now.getTime(),
    ev: input.hook_event_name,
    sid: input.session_id,
    cwd,
    repo,
    branch,
    tool: input.tool_name,
    file,
    cmd,
    prompt: input.hook_event_name === "UserPromptSubmit" ? snippet(input.prompt) : undefined,
  };
  const clean = Object.fromEntries(Object.entries(record).filter(([, v]) => v !== undefined));
  mkdirSync(dir, { recursive: true });
  appendFileSync(monthFile(now), JSON.stringify(clean) + "\\n");
} catch {}
process.exit(0);
`;

export const OPENCODE_PLUGIN = `import { Plugin } from "@opencode/plugin";
import { appendFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";

const dir = process.env.WORK_REPORTER_DIR ?? join(homedir(), ".work-reporter");
const SECRET = /\\b(?:sk|pk|rk|ghp|gho|ghs|github_pat|xox[abprs]|lin_api|AKIA)[-_A-Za-z0-9]{8,}|\\beyJ[-_A-Za-z0-9.]{20,}|\\b(?:password|passwd|token|secret|api[-_ ]?key)\\b\\s*[:=]\\s*\\S+|\\b[A-Za-z0-9_+=-]{32,}\\b/gi;
const INTERESTING_CMD = /^\\s*(gh\\s+(pr|issue)|git\\s+(checkout|switch|commit|push|merge))\\b/;
function snippet(text) {
  if (typeof text !== "string") return undefined;
  const clean = text.replace(SECRET, "[hidden]").replace(/\\s+/g, " ").trim();
  return clean ? Array.from(clean).slice(0, 200).join("") : undefined;
}
function repoName(commonDir) {
  const base = basename(commonDir);
  return base === ".git" ? basename(dirname(commonDir)) : base.replace(/\\.git$/, "");
}
const cache = new Map();
function git(cwd) {
  if (cache.has(cwd)) return cache.get(cwd);
  let result = { root: null, repo: null, branch: null };
  try {
    const out = execFileSync("git", ["rev-parse", "--show-toplevel", "--git-common-dir", "--abbrev-ref", "HEAD"], { cwd, timeout: 800, stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" });
    const [root, common, branch] = out.trim().split("\\n");
    result = { root: root ?? null, repo: common ? repoName(resolve(cwd, common)) : null, branch: branch ?? null };
  } catch {}
  cache.set(cwd, result);
  return result;
}
function monthFile(d) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return join(dir, "events-" + d.getFullYear() + "-" + m + ".jsonl");
}
function log(record) {
  try {
    const now = new Date();
    const { root, repo, branch } = git(String(record.cwd ?? process.cwd()));
    const file = typeof record.file === "string" && root && isAbsolute(record.file) ? relative(root, record.file) : record.file;
    const cmd = typeof record.cmd === "string" && INTERESTING_CMD.test(record.cmd) ? record.cmd.slice(0, 100) : undefined;
    const clean = Object.fromEntries(Object.entries({ t: now.getTime(), ev: record.ev, sid: record.sid, cwd: record.cwd, repo, branch, tool: record.tool, file, cmd, prompt: record.prompt }).filter(([, v]) => v !== undefined));
    mkdirSync(dir, { recursive: true });
    appendFileSync(monthFile(now), JSON.stringify(clean) + "\\n");
  } catch {}
}
export default Plugin.define({
  id: "work-reports",
  async setup(ctx) {
    const cwd = ctx.location?.directory ?? process.cwd();
    await ctx.session.hook("prompt", (event) => {
      try { log({ ev: "UserPromptSubmit", sid: event.sessionID, cwd, prompt: snippet(event.prompt?.text) }); } catch {}
    });
    await ctx.tool.hook("execute.before", (event) => {
      try {
        const input = (event.input ?? {});
        log({ ev: "PostToolUse", sid: event.sessionID, cwd, tool: event.tool, file: typeof input.filePath === "string" ? input.filePath : typeof input.path === "string" ? input.path : undefined, cmd: typeof input.command === "string" ? input.command : undefined });
      } catch {}
    });
    await ctx.tool.hook("execute.after", (event) => {
      try { log({ ev: "ToolDone", sid: event.sessionID, cwd, tool: event.tool }); } catch {}
    });
    const controller = new AbortController();
    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({ signal: controller.signal })) {
          try {
            const type = String(event?.type ?? "");
            if (!type.startsWith("session.")) continue;
            const props = event?.properties ?? {};
            const sid = props.sessionID ?? props.info?.id ?? props.id;
            if (!sid) continue;
            const ev = type === "session.created" ? "SessionStart" : type === "session.deleted" ? "SessionEnd" : type === "session.idle" ? "Stop" : type;
            log({ ev, sid, cwd });
          } catch {}
        }
      } catch {}
    })();
    return () => controller.abort();
  },
});
`;
