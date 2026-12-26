import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type StoredUser = { id: string; email: string; name?: string; role?: string };
export type CliConfig = { apiUrl: string; token: string; user?: StoredUser };

function homeDir(): string {
  return process.env.HOME || homedir();
}

export function configDir(): string {
  const base = process.env.WORK_REPORTS_CONFIG_DIR ?? join(process.env.XDG_CONFIG_HOME ?? join(homeDir(), ".config"), "work-reports");
  return base;
}

export function configPath(): string {
  return join(configDir(), "config.json");
}

function builtInApiUrl(): string {
  const value = process.env.WORK_REPORTS_BUILD_API_URL;
  return value && value.trim() ? value.trim() : "http://localhost:3000";
}

export function defaultApiUrl(): string {
  return (process.env.WORK_REPORTS_API_URL ?? process.env.API_URL ?? builtInApiUrl()).replace(/\/+$/, "");
}

export function loadConfig(): CliConfig {
  const path = configPath();
  let stored: Partial<CliConfig> = {};
  if (existsSync(path)) {
    try {
      const parsed = JSON.parse(readFileSync(path, "utf8")) as Partial<CliConfig>;
      if (parsed && typeof parsed === "object") stored = parsed;
    } catch {
      stored = {};
    }
  }
  return {
    apiUrl: (process.env.WORK_REPORTS_API_URL ?? stored.apiUrl ?? defaultApiUrl()).replace(/\/+$/, ""),
    token: process.env.WORK_REPORTS_TOKEN ?? (stored.token || process.env.API_TOKEN) ?? "",
    user: stored.user,
  };
}

export function saveConfig(config: CliConfig): void {
  mkdirSync(configDir(), { recursive: true });
  const path = configPath();
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  try {
    chmodSync(path, 0o600);
  } catch {}
}

export function clearToken(): void {
  const config = loadConfig();
  saveConfig({ apiUrl: config.apiUrl, token: "", user: undefined });
}

export function accountStatePath(apiUrl: string, userId: string): string {
  const hash = createHash("sha256").update(`${apiUrl}|${userId}`).digest("hex").slice(0, 12);
  return join(configDir(), "state", `sync-${hash}.json`);
}

export function hookPath(): string {
  return join(configDir(), "hook.mjs");
}

export function opencodePluginDir(): string {
  const base = process.env.XDG_CONFIG_HOME ?? join(homeDir(), ".config");
  return join(base, "opencode", "plugins", "work-reports");
}

export function opencodeConfigPath(): string {
  const base = process.env.XDG_CONFIG_HOME ?? join(homeDir(), ".config");
  for (const name of ["opencode.json", "opencode.jsonc"]) {
    const path = join(base, "opencode", name);
    if (existsSync(path)) return path;
  }
  return join(base, "opencode", "opencode.json");
}

export function opencodeCommandPath(): string {
  const base = process.env.XDG_CONFIG_HOME ?? join(homeDir(), ".config");
  return join(base, "opencode", "commands", "work-reports-sync.md");
}

export function claudeSettingsPath(): string {
  return join(homeDir(), ".claude", "settings.json");
}

export function claudeCommandPath(): string {
  return join(homeDir(), ".claude", "commands", "work-reports-sync.md");
}

export function claudeConfigPath(): string {
  return join(homeDir(), ".claude.json");
}
