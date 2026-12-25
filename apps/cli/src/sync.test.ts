import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileStatuses, loadState, sync } from "./sync.ts";

const dirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "wr-cli-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const event = (n: number) => JSON.stringify({ t: 1796564007000 + n, ev: "UserPromptSubmit", sid: `s${n}`, repo: "r", branch: `STY-${n}` });

function fakeApi(failTimes = 0, status = 200) {
  const calls: { events: unknown[] }[] = [];
  let fails = failTimes;
  const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
    if (fails > 0) {
      fails--;
      if (status >= 400 && status < 500) return new Response("unauthorized", { status });
      throw new Error("network down");
    }
    const body = JSON.parse(String(init?.body)) as { events: unknown[] };
    calls.push(body);
    return Response.json({ received: body.events.length, inserted: body.events.length });
  }) as typeof fetch;
  return { calls, fetchImpl };
}

function baseOpts(dir: string, overrides: Partial<Parameters<typeof sync>[0]> = {}) {
  return {
    dir,
    statePath: join(dir, "sync-state.json"),
    apiUrl: "http://api.test",
    apiToken: "token",
    batchSize: 2,
    maxRetries: 3,
    retryBaseMs: 1,
    log: () => {},
    ...overrides,
  };
}

describe("sync", () => {
  test("sends pending events in batches and advances the cursor", async () => {
    const dir = tempDir();
    writeFileSync(join(dir, "events-2026-12.jsonl"), [event(1), event(2), event(3)].join("\n") + "\n");
    const api = fakeApi();
    const result = await sync(baseOpts(dir, { fetchImpl: api.fetchImpl }));
    expect(result.ok).toBe(true);
    expect(result.totalEvents).toBe(3);
    expect(result.totalInserted).toBe(3);
    expect(api.calls.map((c) => c.events.length)).toEqual([2, 1]);
    const state = loadState(join(dir, "sync-state.json"));
    expect(state.files["events-2026-12.jsonl"]?.offset).toBe(readFileSync(join(dir, "events-2026-12.jsonl")).length);

    const again = await sync(baseOpts(dir, { fetchImpl: api.fetchImpl }));
    expect(again.totalEvents).toBe(0);
    expect(api.calls).toHaveLength(2);
  });

  test("leaves a trailing partial line for the next run", async () => {
    const dir = tempDir();
    const file = join(dir, "events-2026-12.jsonl");
    writeFileSync(file, `${event(1)}\n{"t":1796`);
    const api = fakeApi();
    const first = await sync(baseOpts(dir, { fetchImpl: api.fetchImpl }));
    expect(first.totalEvents).toBe(1);
    expect(api.calls).toHaveLength(1);
    expect(loadState(join(dir, "sync-state.json")).files["events-2026-12.jsonl"]?.offset).toBe(Buffer.byteLength(`${event(1)}\n`));

    appendFileSync(file, '000,"ev":"Stop","sid":"s2"}\n');
    const second = await sync(baseOpts(dir, { fetchImpl: api.fetchImpl }));
    expect(second.totalEvents).toBe(1);
    expect(api.calls).toHaveLength(2);
    expect(loadState(join(dir, "sync-state.json")).files["events-2026-12.jsonl"]?.offset).toBe(readFileSync(file).length);
  });

  test("retries transient failures and keeps the cursor on permanent failure", async () => {
    const dir = tempDir();
    const file = join(dir, "events-2026-12.jsonl");
    writeFileSync(file, `${event(1)}\n${event(2)}\n${event(3)}\n`);
    const flaky = fakeApi(2);
    const ok = await sync(baseOpts(dir, { fetchImpl: flaky.fetchImpl }));
    expect(ok.ok).toBe(true);
    expect(ok.totalEvents).toBe(3);
    expect(flaky.calls.map((c) => c.events.length)).toEqual([2, 1]);

    const dir2 = tempDir();
    const file2 = join(dir2, "events-2026-12.jsonl");
    writeFileSync(file2, `${event(1)}\n${event(2)}\n${event(3)}\n`);
    const denied = fakeApi(5, 401);
    const failed = await sync(baseOpts(dir2, { fetchImpl: denied.fetchImpl }));
    expect(failed.ok).toBe(false);
    expect(failed.results[0]?.error).toContain("API 401");
    expect(failed.totalInserted).toBe(0);
    expect(loadState(join(dir2, "sync-state.json")).files["events-2026-12.jsonl"]).toBeUndefined();
  });

  test("skips invalid lines and resets the cursor when the file shrinks", async () => {
    const dir = tempDir();
    const file = join(dir, "events-2026-12.jsonl");
    writeFileSync(file, `not json\n${event(1)}\n\n`);
    const api = fakeApi();
    const first = await sync(baseOpts(dir, { fetchImpl: api.fetchImpl }));
    expect(first.ok).toBe(true);
    expect(first.results[0]?.skipped).toBe(1);
    expect(first.totalEvents).toBe(1);
    expect(loadState(join(dir, "sync-state.json")).files["events-2026-12.jsonl"]?.offset).toBe(readFileSync(file).length);

    writeFileSync(file, `${event(2)}\n`);
    const second = await sync(baseOpts(dir, { fetchImpl: api.fetchImpl }));
    expect(second.totalEvents).toBe(1);
    expect(api.calls.flatMap((c) => c.events).length).toBe(2);
  });

  test("dry run counts pending events without posting or saving state", async () => {
    const dir = tempDir();
    writeFileSync(join(dir, "events-2026-12.jsonl"), `${event(1)}\n${event(2)}\n`);
    const api = fakeApi();
    const result = await sync(baseOpts(dir, { fetchImpl: api.fetchImpl, dryRun: true }));
    expect(result.totalEvents).toBe(2);
    expect(api.calls).toHaveLength(0);
    expect(loadState(join(dir, "sync-state.json")).files).toEqual({});
  });

  test("reports pending bytes and complete lines for status", async () => {
    const dir = tempDir();
    const file = join(dir, "events-2026-12.jsonl");
    writeFileSync(file, `${event(1)}\n${event(2)}\n`);
    const api = fakeApi();
    await sync(baseOpts(dir, { fetchImpl: api.fetchImpl, batchSize: 1 }));
    appendFileSync(file, `${event(3)}\n{"partial":`);
    const [status] = fileStatuses(dir, join(dir, "sync-state.json"));
    expect(status?.syncedBytes).toBe(Buffer.byteLength(`${event(1)}\n${event(2)}\n`));
    expect(status?.pendingBytes).toBe(Buffer.byteLength(`${event(3)}\n{"partial":`));
    expect(status?.pendingCompleteLines).toBe(1);
  });
});
