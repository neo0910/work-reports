import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { accountStatePath, loadConfig } from "./config.ts";
import { defaultReporterDir, fileStatuses, sync } from "./sync.ts";
import { fetchMe } from "./login.ts";

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

function ok(value: unknown): ToolResult {
  return { content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }] };
}

function fail(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

async function apiRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  const config = loadConfig();
  if (!config.token) throw new Error("Not logged in. Run `work-reports login` first.");
  const response = await fetch(`${config.apiUrl}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${config.token}`,
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  if (!response.ok) {
    if (response.status === 401) throw new Error("Unauthorized: run `work-reports login` again.");
    throw new Error(`API ${response.status}: ${text.slice(0, 300)}`);
  }
  return (text ? JSON.parse(text) : {}) as T;
}

async function runSyncNow(month?: string): Promise<unknown> {
  const config = loadConfig();
  if (!config.token) throw new Error("Not logged in. Run `work-reports login` first.");
  const user = config.user ?? (await fetchMe(config.apiUrl, config.token));
  const statePath = accountStatePath(config.apiUrl, user.id);
  const result = await sync({
    dir: defaultReporterDir(),
    statePath,
    apiUrl: config.apiUrl,
    apiToken: config.token,
    batchSize: 500,
    maxRetries: 3,
    month,
    dryRun: false,
    log: () => {},
  });
  return {
    ok: result.ok,
    events: result.totalEvents,
    inserted: result.totalInserted,
    files: result.results.map((r) => ({ file: r.file, events: r.events, inserted: r.inserted, pendingBytes: r.pendingBytes, error: r.error })),
  };
}

export async function runMcpServer(): Promise<void> {
  const server = new McpServer({ name: "work-reports", version: "0.1.0" });

  server.registerTool(
    "get_status",
    { description: "Show Work Reports login state, API URL, synced user and pending local events." },
    async () => {
      try {
        const config = loadConfig();
        const status: Record<string, unknown> = {
          apiUrl: config.apiUrl,
          loggedIn: !!config.token,
          user: config.user ?? null,
          pending: fileStatuses(defaultReporterDir(), config.user ? accountStatePath(config.apiUrl, config.user.id) : accountStatePath(config.apiUrl, "anonymous")).map((f) => ({
            file: f.file,
            pendingBytes: f.pendingBytes,
            pendingCompleteLines: f.pendingCompleteLines,
            lastSyncedAt: f.lastSyncedAt,
          })),
        };
        if (config.token) {
          try {
            status.user = await fetchMe(config.apiUrl, config.token);
          } catch (error) {
            status.authError = error instanceof Error ? error.message : String(error);
          }
        }
        return ok(status);
      } catch (error) {
        return fail(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    "sync_now",
    {
      description: "Upload new local Work Reports events to the API now. Optionally restrict to one month.",
      inputSchema: { month: z.string().regex(/^\d{4}-\d{2}$/).optional().describe("Month in YYYY-MM format") },
    },
    async ({ month }) => {
      try {
        return ok(await runSyncNow(month));
      } catch (error) {
        return fail(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    "list_pending_days",
    {
      description: "List day/key pairs with tracked time and no manual daily description in a month.",
      inputSchema: { month: z.string().regex(/^\d{4}-\d{2}$/).describe("Month in YYYY-MM format") },
    },
    async ({ month }) => {
      try {
        return ok(await apiRequest("GET", `/api/months/${month}/pending-descriptions`));
      } catch (error) {
        return fail(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    "get_day_context",
    {
      description: "Return grouped event context (sessions, prompts, files, tools, commands, window) for one day and key.",
      inputSchema: {
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Date in YYYY-MM-DD format"),
        key: z.string().min(1).describe("Ticket or no-ticket key"),
      },
    },
    async ({ date, key }) => {
      try {
        return ok(await apiRequest("GET", `/api/days/${date}/context?key=${encodeURIComponent(key)}`));
      } catch (error) {
        return fail(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    "save_day_description",
    {
      description: "Save the manual daily description for a day/key pair.",
      inputSchema: {
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        key: z.string().min(1),
        description: z.string().max(2000),
      },
    },
    async ({ date, key, description }) => {
      try {
        return ok(await apiRequest("PUT", `/api/days/${date}/entries/${encodeURIComponent(key)}`, { description }));
      } catch (error) {
        return fail(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    "save_key_meta",
    {
      description: "Save the title and/or description of a key (ticket).",
      inputSchema: {
        key: z.string().min(1),
        title: z.string().max(500).optional(),
        description: z.string().max(5000).optional(),
      },
    },
    async ({ key, title, description }) => {
      try {
        const body: Record<string, unknown> = { source: "manual" };
        if (title !== undefined) body.title = title;
        if (description !== undefined) body.description = description;
        return ok(await apiRequest("PUT", `/api/key-meta/${encodeURIComponent(key)}`, body));
      } catch (error) {
        return fail(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    "save_month_notes",
    {
      description: "Save manual monthly notes for a key. Manual notes override generated notes in the report.",
      inputSchema: {
        month: z.string().regex(/^\d{4}-\d{2}$/),
        key: z.string().min(1),
        notes: z.string().max(2000),
      },
    },
    async ({ month, key, notes }) => {
      try {
        return ok(await apiRequest("PUT", `/api/months/${month}/keys/${encodeURIComponent(key)}`, { notes }));
      } catch (error) {
        return fail(error instanceof Error ? error.message : String(error));
      }
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
