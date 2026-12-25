import { expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { dailyRows, summarize } from "../src/aggregate.ts";
import { optsFromConfig } from "../src/config.ts";

const dir = process.env.WORK_REPORTER_DIR ?? join(homedir(), ".work-reporter");
const hasLocalData = existsSync(join(dir, "events-2026-12.jsonl")) && existsSync(join(dir, "config.json"));

test.skipIf(!hasLocalData)("matches the legacy aggregate.ts on real events and config", async () => {
  const legacy = await import(join(dir, "bin/aggregate.ts"));
  const config = JSON.parse(readFileSync(join(dir, "config.json"), "utf8"));
  const systemZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const legacyOpts = {
    ...legacy.defaults,
    overrides: (config.overrides ?? []).map((o: { from: string; to: string; key: string }) => ({
      from: Date.parse(o.from),
      to: Date.parse(o.to),
      key: o.key,
    })),
    merge: config.merge ?? [],
    drop: config.drop ?? [],
    idleMs: config.tracking?.idle_minutes ? config.tracking.idle_minutes * 60_000 : legacy.defaults.idleMs,
    ticketRe: config.tracking?.ticket_keys?.length
      ? legacy.ticketRegex(config.tracking.ticket_keys)
      : legacy.defaults.ticketRe,
  };
  const newOpts = optsFromConfig(config, systemZone);

  const months = readdirSync(dir)
    .map((f) => /^events-(\d{4}-\d{2})\.jsonl$/.exec(f)?.[1])
    .filter((m): m is string => !!m)
    .sort();
  expect(months).toContain("2026-12");

  for (const month of months) {
    const events = readFileSync(join(dir, `events-${month}.jsonl`), "utf8")
      .split("\n")
      .filter(Boolean)
      .flatMap((line) => {
        try {
          return [JSON.parse(line)];
        } catch {
          return [];
        }
      });
    expect(events.length).toBeGreaterThan(0);
    expect(dailyRows(events, newOpts)).toEqual(legacy.dailyRows(events, legacyOpts));
    expect(summarize(events, newOpts)).toEqual(legacy.summarize(events, legacyOpts));
  }
});
