import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { claudeCommandPath, opencodeCommandPath } from "./config.ts";
import { LEGACY_SYNC_COMMANDS, runInit, SYNC_COMMAND } from "./init.ts";

const ENV_KEYS = ["HOME", "XDG_CONFIG_HOME", "WORK_REPORTS_CONFIG_DIR", "WORK_REPORTER_DIR"] as const;
const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
const dirs: string[] = [];

function isolate(): string {
  const dir = mkdtempSync(join(tmpdir(), "wr-init-"));
  dirs.push(dir);
  process.env.HOME = dir;
  process.env.XDG_CONFIG_HOME = join(dir, ".config");
  process.env.WORK_REPORTS_CONFIG_DIR = join(dir, ".config", "work-reports");
  process.env.WORK_REPORTER_DIR = join(dir, ".work-reporter");
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

describe("init slash commands", () => {
  test("dry run reports slash commands without creating files", () => {
    isolate();
    const lines = runInit({ agents: new Set(["claude", "opencode"]), dryRun: true });
    expect(lines.some((line) => line.startsWith("claude: slash command would be added"))).toBe(true);
    expect(lines.some((line) => line.startsWith("opencode: slash command would be added"))).toBe(true);
    expect(existsSync(claudeCommandPath())).toBe(false);
    expect(existsSync(opencodeCommandPath())).toBe(false);
  });

  test("installs the sync slash command for both agents and is idempotent", () => {
    isolate();
    runInit({ agents: new Set(["claude", "opencode"]), dryRun: false });
    expect(readFileSync(claudeCommandPath(), "utf8")).toBe(SYNC_COMMAND);
    expect(readFileSync(opencodeCommandPath(), "utf8")).toBe(SYNC_COMMAND);
    expect(SYNC_COMMAND).toContain("sync_now");
    expect(SYNC_COMMAND).toContain("list_pending_days");
    expect(SYNC_COMMAND).toContain("get_day_context");
    expect(SYNC_COMMAND).toContain("save_day_description");

    const second = runInit({ agents: new Set(["claude", "opencode"]), dryRun: false });
    expect(second.filter((line) => line.includes("slash command already installed, skipped"))).toHaveLength(2);
  });

  test("updates the previous default slash command in place", () => {
    isolate();
    const path = opencodeCommandPath();
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, LEGACY_SYNC_COMMANDS[0]!);
    const lines = runInit({ agents: new Set(["opencode"]), dryRun: false });
    expect(readFileSync(path, "utf8")).toBe(SYNC_COMMAND);
    expect(lines.some((line) => line.includes("slash command updated"))).toBe(true);
  });

  test("dry run reports an update without changing the previous default command", () => {
    isolate();
    const path = opencodeCommandPath();
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, LEGACY_SYNC_COMMANDS[0]!);
    const lines = runInit({ agents: new Set(["opencode"]), dryRun: true });
    expect(readFileSync(path, "utf8")).toBe(LEGACY_SYNC_COMMANDS[0]!);
    expect(lines.some((line) => line.includes("slash command would be updated"))).toBe(true);
  });

  test("leaves an existing customized slash command unchanged", () => {
    isolate();
    const path = opencodeCommandPath();
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, "custom command\n");
    const lines = runInit({ agents: new Set(["opencode"]), dryRun: false });
    expect(readFileSync(path, "utf8")).toBe("custom command\n");
    expect(lines.some((line) => line.includes("left unchanged"))).toBe(true);
    expect(existsSync(claudeCommandPath())).toBe(false);
  });
});
