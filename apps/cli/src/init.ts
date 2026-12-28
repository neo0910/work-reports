import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  claudeCommandPath,
  claudeConfigPath,
  claudeSettingsPath,
  configDir,
  hookPath,
  opencodeCommandPath,
  opencodeConfigPath,
  opencodePluginDir,
} from "./config.ts";
import { HOOK_SCRIPT, OPENCODE_PLUGIN } from "./hook.ts";

export const NPM_PACKAGE = "@neo0910/work-reports";
export type AgentName = "claude" | "opencode";

export const SYNC_COMMAND = `---
description: Sync local Work Reports events and fill missing daily descriptions
---

Sync local Work Reports events and fill missing daily descriptions.

1. Call the work-reports MCP tool \`sync_now\`.
2. Use the month from \`$ARGUMENTS\` if it matches \`YYYY-MM\`; otherwise use the current month.
3. Call \`list_pending_days\` for that month.
4. For each pending date/key pair, call \`get_day_context\`, write a concise 2-4 sentence description in English of the actual work based only on the returned context (prompts, branches, edited files, commands, time window), and save it with \`save_day_description\`. Do not invent details; skip entries whose context is empty or unclear.
5. Report the sync counts, how many descriptions were saved, and any entries skipped or failed.
`;

export const LEGACY_SYNC_COMMANDS = [
  `---
description: Sync local Work Reports events to the API
---

Call the work-reports MCP tool \`sync_now\` to upload new local events and report the result.
`,
];

function installSyncCommand(path: string, label: string, dryRun: boolean, log: (line: string) => void): void {
  if (existsSync(path)) {
    const existing = readFileSync(path, "utf8");
    if (existing === SYNC_COMMAND) {
      log(`${label}: slash command already installed, skipped`);
    } else if (LEGACY_SYNC_COMMANDS.includes(existing)) {
      log(`${label}: slash command ${dryRun ? "would be updated" : "updated"}: ${path}`);
      if (!dryRun) writeFileSync(path, SYNC_COMMAND);
    } else {
      log(`${label}: slash command already exists, left unchanged: ${path}`);
    }
    return;
  }
  log(`${label}: slash command ${dryRun ? "would be added to" : "added to"} ${path}`);
  if (!dryRun) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, SYNC_COMMAND);
  }
}

function readJson(path: string): Record<string, any> {
  if (!existsSync(path)) return {};
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, any>;
}

function readJsonc(path: string): Record<string, any> {
  if (!existsSync(path)) return {};
  const raw = readFileSync(path, "utf8");
  try {
    return JSON.parse(raw) as Record<string, any>;
  } catch {
    const withoutComments = raw.replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    const withoutTrailing = withoutComments.replace(/,\s*([}\]])/g, "$1");
    return JSON.parse(withoutTrailing) as Record<string, any>;
  }
}

function backup(path: string): void {
  if (!existsSync(path)) return;
  copyFileSync(path, `${path}.bak`);
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  backup(path);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function hookCommand(): string {
  return `node ${shellQuote(hookPath())}`;
}

function claudeHasReporterHook(settings: Record<string, any>): boolean {
  const hooks = settings.hooks;
  if (!hooks || typeof hooks !== "object") return false;
  return JSON.stringify(hooks).includes("work-reporter") || JSON.stringify(hooks).includes("work-reports");
}

function installClaudeHooks(agents: Set<AgentName>, dryRun: boolean, log: (line: string) => void): void {
  if (!agents.has("claude")) return;
  const path = claudeSettingsPath();
  const settings = readJson(path);
  if (claudeHasReporterHook(settings)) {
    log("claude: event hooks already installed, skipped");
  } else {
    const entry = () => ({ hooks: [{ type: "command", command: hookCommand() }] });
    settings.hooks = settings.hooks && typeof settings.hooks === "object" ? settings.hooks : {};
    for (const event of ["SessionStart", "UserPromptSubmit", "PostToolUse", "Stop"]) {
      settings.hooks[event] = Array.isArray(settings.hooks[event]) ? settings.hooks[event] : [];
      settings.hooks[event].push(entry());
    }
    log(`claude: hooks added to ${path}`);
    if (!dryRun) writeJson(path, settings);
  }

  const configPath = claudeConfigPath();
  if (existsSync(configPath)) {
    try {
      const config = readJson(configPath);
      const servers = config.mcpServers && typeof config.mcpServers === "object" ? config.mcpServers : {};
      if (servers["work-reports"]) {
        log("claude: MCP server already registered, skipped");
      } else {
        servers["work-reports"] = { type: "stdio", command: "npx", args: ["-y", `${NPM_PACKAGE}@latest`, "mcp"] };
        config.mcpServers = servers;
        log(`claude: MCP server added to ${configPath}`);
        if (!dryRun) writeJson(configPath, config);
      }
    } catch (error) {
      log(`claude: could not update ${configPath}: ${error instanceof Error ? error.message : String(error)}`);
    }
  } else {
    log("claude: ~/.claude.json not found; run `claude mcp add --scope user work-reports -- npx -y @neo0910/work-reports@latest mcp`");
  }
}

function opencodeHasReporterPlugin(config: Record<string, any>): boolean {
  const plugins = Array.isArray(config.plugins) ? config.plugins : [];
  return JSON.stringify(plugins).includes("work-reporter") || JSON.stringify(plugins).includes("work-reports");
}

function installOpenCode(agents: Set<AgentName>, dryRun: boolean, log: (line: string) => void): void {
  if (!agents.has("opencode")) return;
  const configPath = opencodeConfigPath();
  let config: Record<string, any> = {};
  if (existsSync(configPath)) {
    try {
      config = readJsonc(configPath);
    } catch (error) {
      log(`opencode: could not parse ${configPath}: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
  }
  let changed = false;
  if (opencodeHasReporterPlugin(config)) {
    log("opencode: event plugin already installed, skipped");
  } else {
    const pluginDir = opencodePluginDir();
    log(`opencode: plugin written to ${join(pluginDir, "index.ts")}`);
    if (!dryRun) {
      mkdirSync(pluginDir, { recursive: true });
      writeFileSync(join(pluginDir, "index.ts"), OPENCODE_PLUGIN);
    }
    config.plugins = Array.isArray(config.plugins) ? config.plugins : [];
    if (!config.plugins.includes(pluginDir)) {
      config.plugins.push(pluginDir);
      changed = true;
    }
  }

  let container: Record<string, any>;
  let key: "servers" | "direct";
  if (config.mcp && typeof config.mcp === "object") {
    if (config.mcp.servers && typeof config.mcp.servers === "object") {
      container = config.mcp.servers;
      key = "servers";
    } else {
      container = config.mcp;
      key = "direct";
    }
  } else {
    config.mcp = { servers: {} };
    container = config.mcp.servers;
    key = "servers";
  }
  if (container["work-reports"]) {
    log("opencode: MCP server already registered, skipped");
  } else {
    container["work-reports"] = { type: "local", command: ["npx", "-y", `${NPM_PACKAGE}@latest`, "mcp"], enabled: true };
    changed = true;
    log(`opencode: MCP server added (${key}) to ${configPath}`);
  }
  if (changed && !dryRun) writeJson(configPath, config);
  if (dryRun && changed && !existsSync(configPath)) log(`opencode: config would be created at ${configPath}`);
}

export function runInit(options: { agents: Set<AgentName>; dryRun: boolean }): string[] {
  const lines: string[] = [];
  const log = (line: string) => lines.push(line);
  if (!options.dryRun) {
    mkdirSync(configDir(), { recursive: true });
    writeFileSync(hookPath(), HOOK_SCRIPT, { mode: 0o755 });
    log(`hook script written to ${hookPath()}`);
    try {
      execFileSync(process.execPath, ["--version"], { stdio: "ignore" });
    } catch {}
  } else {
    log(`would write hook script to ${hookPath()}`);
  }
  installClaudeHooks(options.agents, options.dryRun, log);
  installOpenCode(options.agents, options.dryRun, log);
  if (options.agents.has("claude")) {
    installSyncCommand(claudeCommandPath(), "claude", options.dryRun, log);
  }
  if (options.agents.has("opencode")) {
    installSyncCommand(opencodeCommandPath(), "opencode", options.dryRun, log);
  }
  if (!options.dryRun) log("done: start a new agent session to pick up hooks, MCP and slash commands");
  else log("dry run: no files changed");
  return lines;
}

export function parseAgents(raw: string | undefined): Set<AgentName> {
  if (!raw || raw === "all") return new Set<AgentName>(["claude", "opencode"]);
  const agents = new Set<AgentName>();
  for (const part of raw.split(",")) {
    const value = part.trim().toLowerCase();
    if (value === "claude" || value === "opencode") agents.add(value);
    else if (value === "all") {
      agents.add("claude");
      agents.add("opencode");
    } else if (value) throw new Error(`unknown agent: ${value}`);
  }
  if (agents.size === 0) throw new Error("no agents selected");
  return agents;
}
