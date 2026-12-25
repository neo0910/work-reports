import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export type FileCursor = { offset: number; updatedAt: string };
export type SyncState = { version: 1; files: Record<string, FileCursor> };
export type SyncOptions = {
  dir: string;
  statePath: string;
  apiUrl: string;
  apiToken: string;
  batchSize: number;
  maxRetries: number;
  retryBaseMs?: number;
  month?: string;
  dryRun?: boolean;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  log?: (message: string) => void;
};

export type FileResult = {
  file: string;
  size: number;
  startOffset: number;
  endOffset: number;
  pendingBytes: number;
  events: number;
  inserted: number;
  skipped: number;
  batches: number;
  error?: string;
};

export type SyncResult = { ok: boolean; results: FileResult[]; totalEvents: number; totalInserted: number };

const EVENT_FILE_RE = /^events-(\d{4}-\d{2})\.jsonl$/;

export function defaultReporterDir(): string {
  return process.env.WORK_REPORTER_DIR ?? join(homedir(), ".work-reporter");
}

export function defaultStatePath(dir: string): string {
  return join(dir, "sync-state.json");
}

export function listEventFiles(dir: string, month?: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => {
      const match = EVENT_FILE_RE.exec(name);
      return !!match && (!month || match[1] === month);
    })
    .sort();
}

export function loadState(path: string): SyncState {
  if (!existsSync(path)) return { version: 1, files: {} };
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Partial<SyncState>;
    if (!parsed || typeof parsed !== "object" || typeof parsed.files !== "object" || parsed.files === null) {
      return { version: 1, files: {} };
    }
    const files: Record<string, FileCursor> = {};
    for (const [name, cursor] of Object.entries(parsed.files)) {
      const offset = Number((cursor as FileCursor | undefined)?.offset);
      if (Number.isFinite(offset) && offset >= 0) {
        files[name] = {
          offset: Math.floor(offset),
          updatedAt: typeof cursor?.updatedAt === "string" ? cursor.updatedAt : new Date(0).toISOString(),
        };
      }
    }
    return { version: 1, files };
  } catch {
    return { version: 1, files: {} };
  }
}

export function saveState(path: string, state: SyncState): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(tmp, path);
}

type ParsedLine = { event: unknown; endOffset: number };

function parseCompleteLines(buffer: Buffer, startOffset: number): { lines: ParsedLine[]; skipped: number; completeEnd: number } {
  const lastNewline = buffer.lastIndexOf(0x0a);
  if (lastNewline < 0) return { lines: [], skipped: 0, completeEnd: startOffset };
  const complete = buffer.subarray(0, lastNewline + 1);
  const lines: ParsedLine[] = [];
  let skipped = 0;
  let lineStart = 0;
  for (let i = 0; i <= complete.length; i++) {
    if (i === complete.length || complete[i] === 0x0a) {
      let raw = complete.subarray(lineStart, i);
      if (raw.length > 0 && raw[raw.length - 1] === 0x0d) raw = raw.subarray(0, raw.length - 1);
      const text = raw.toString("utf8").trim();
      const endOffset = startOffset + i + 1;
      if (text) {
        try {
          lines.push({ event: JSON.parse(text), endOffset });
        } catch {
          skipped++;
        }
      }
      lineStart = i + 1;
    }
  }
  return { lines, skipped, completeEnd: startOffset + complete.length };
}

class NonRetryableError extends Error {}

async function postBatch(
  opts: SyncOptions,
  events: unknown[],
  log: (message: string) => void,
): Promise<{ received: number; inserted: number }> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const retryBaseMs = opts.retryBaseMs ?? 500;
  let lastError: unknown;
  for (let attempt = 0; attempt <= opts.maxRetries; attempt++) {
    try {
      const response = await fetchImpl(`${opts.apiUrl}/api/ingest/events`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiToken}` },
        body: JSON.stringify({ events }),
        signal: AbortSignal.timeout(60_000),
      });
      if (response.ok) {
        const body = (await response.json()) as { received?: number; inserted?: number };
        return { received: body.received ?? events.length, inserted: body.inserted ?? 0 };
      }
      const text = await response.text().catch(() => "");
      const message = `API ${response.status}: ${text.slice(0, 300)}`;
      if (response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429) {
        throw new NonRetryableError(message);
      }
      lastError = new Error(message);
    } catch (error) {
      if (error instanceof NonRetryableError) throw error;
      lastError = error;
    }
    if (attempt < opts.maxRetries) {
      const delay = retryBaseMs * 2 ** attempt;
      log(`retry ${attempt + 1}/${opts.maxRetries} in ${delay}ms: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
      await sleep(delay);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export async function sync(opts: SyncOptions): Promise<SyncResult> {
  const log = opts.log ?? ((message: string) => console.log(message));
  const fetchImpl = opts.fetchImpl ?? fetch;
  const state = loadState(opts.statePath);
  const files = listEventFiles(opts.dir, opts.month);
  const results: FileResult[] = [];
  let allOk = true;

  for (const file of files) {
    const path = join(opts.dir, file);
    const size = statSync(path).size;
    const cursor = state.files[file] ?? { offset: 0, updatedAt: new Date(0).toISOString() };
    let offset = cursor.offset > size ? 0 : cursor.offset;
    const startOffset = offset;
    const result: FileResult = {
      file,
      size,
      startOffset,
      endOffset: offset,
      pendingBytes: size - offset,
      events: 0,
      inserted: 0,
      skipped: 0,
      batches: 0,
    };
    results.push(result);

    let buffer: Buffer;
    try {
      buffer = readFileSync(path);
    } catch (error) {
      result.error = error instanceof Error ? error.message : String(error);
      allOk = false;
      continue;
    }
    const parsed = parseCompleteLines(buffer.subarray(offset), offset);
    result.skipped = parsed.skipped;
    result.events = parsed.lines.length;

    if (opts.dryRun) {
      result.endOffset = offset;
      result.pendingBytes = size - offset;
      log(`${file}: dry run, ${parsed.lines.length} events pending (${size - offset} bytes)`);
      continue;
    }

    if (parsed.lines.length === 0) {
      if (parsed.completeEnd !== offset) {
        offset = parsed.completeEnd;
        state.files[file] = { offset, updatedAt: new Date().toISOString() };
        saveState(opts.statePath, state);
      }
      result.endOffset = offset;
      result.pendingBytes = size - offset;
      if (parsed.skipped > 0) log(`${file}: skipped ${parsed.skipped} invalid lines`);
      continue;
    }

    try {
      for (let i = 0; i < parsed.lines.length; i += opts.batchSize) {
        const batch = parsed.lines.slice(i, i + opts.batchSize);
        const body = await postBatch(opts, batch.map((line) => line.event), log);
        result.batches++;
        result.inserted += body.inserted;
        offset = batch[batch.length - 1]!.endOffset;
        state.files[file] = { offset, updatedAt: new Date().toISOString() };
        saveState(opts.statePath, state);
      }
      if (parsed.completeEnd !== offset) {
        offset = parsed.completeEnd;
        state.files[file] = { offset, updatedAt: new Date().toISOString() };
        saveState(opts.statePath, state);
      }
      result.endOffset = offset;
      result.pendingBytes = size - offset;
      log(
        `${file}: synced ${parsed.lines.length} events in ${result.batches} batch${result.batches === 1 ? "" : "es"}, inserted ${result.inserted}` +
          (parsed.skipped ? `, skipped ${parsed.skipped} invalid lines` : ""),
      );
    } catch (error) {
      result.error = error instanceof Error ? error.message : String(error);
      result.endOffset = offset;
      result.pendingBytes = size - offset;
      allOk = false;
      log(`${file}: stopped at byte ${offset} of ${size}: ${result.error}`);
      break;
    }
  }

  return {
    ok: allOk,
    results,
    totalEvents: results.reduce((sum, r) => sum + r.events, 0),
    totalInserted: results.reduce((sum, r) => sum + r.inserted, 0),
  };
}

export type FileStatus = {
  file: string;
  size: number;
  syncedBytes: number;
  pendingBytes: number;
  lastSyncedAt: string | null;
  pendingCompleteLines: number;
};

export function fileStatuses(dir: string, statePath: string, month?: string): FileStatus[] {
  const state = loadState(statePath);
  return listEventFiles(dir, month).map((file) => {
    const path = join(dir, file);
    const size = statSync(path).size;
    const cursor = state.files[file];
    const offset = cursor && cursor.offset <= size ? cursor.offset : 0;
    let pendingCompleteLines = 0;
    try {
      const pending = readFileSync(path).subarray(offset);
      const lastNewline = pending.lastIndexOf(0x0a);
      if (lastNewline >= 0) {
        const complete = pending.subarray(0, lastNewline + 1).toString("utf8");
        pendingCompleteLines = complete.split("\n").filter((line) => line.trim()).length;
      }
    } catch {
      pendingCompleteLines = 0;
    }
    return {
      file,
      size,
      syncedBytes: offset,
      pendingBytes: size - offset,
      lastSyncedAt: cursor?.updatedAt ?? null,
      pendingCompleteLines,
    };
  });
}

export async function checkHealth(apiUrl: string, fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetchImpl(`${apiUrl}/api/health`, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return { ok: false, error: `API ${response.status}` };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
