import { describe, expect, test } from "bun:test";
import {
  buildSegments,
  dailyRows,
  hoursMinutes,
  secondsByKey,
  summarize,
  ticketRegex,
  wholeMinutes,
  type Ev,
  type Opts,
} from "../src/aggregate.ts";
import { optsFromConfig } from "../src/config.ts";

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 10, 9, 0);

function opts(extra: Partial<Opts> = {}): Opts {
  return { idleMs: 20 * MIN, ticketRe: ticketRegex(["STY"]), timeZone: "Europe/Minsk", ...extra };
}

function work(t: number, sid: string, branch: string | null, extra: Partial<Ev> = {}): Ev {
  return { t, ev: "UserPromptSubmit", sid, repo: "demo", branch, ...extra };
}

describe("buildSegments", () => {
  test("counts a pause between work events toward the latest key", () => {
    const events = [work(T0, "s1", "feature/STY-1"), work(T0 + 10 * MIN, "s1", "feature/STY-1"), work(T0 + 15 * MIN, "s1", "feature/STY-1")];
    const segs = buildSegments(events, opts());
    expect(segs.map((s) => [s.key, s.start - T0, s.end - T0])).toEqual([
      ["STY-1", 0, 10 * MIN],
      ["STY-1", 10 * MIN, 15 * MIN],
    ]);
    expect(summarize(events, opts())).toEqual([{ key: "STY-1", seconds: 900, minutes: 15, days: ["2026-12-10"] }]);
  });

  test("silence longer than idleMs is a break and is not counted", () => {
    const events = [work(T0, "s1", "STY-1"), work(T0 + 5 * MIN, "s1", "STY-1"), work(T0 + 25 * MIN + 1, "s1", "STY-1")];
    const segs = buildSegments(events, opts());
    expect(segs).toHaveLength(1);
    expect(segs[0]!.end - segs[0]!.start).toBe(5 * MIN);
  });

  test("idleMs from opts changes the break threshold", () => {
    const events = [work(T0, "s1", "STY-1"), work(T0 + 10 * MIN, "s1", "STY-1")];
    expect(buildSegments(events, opts({ idleMs: 5 * MIN }))).toHaveLength(0);
    expect(buildSegments(events, opts({ idleMs: 15 * MIN }))).toHaveLength(1);
  });

  test("segments are laid on one timeline so interleaved sessions are not counted twice", () => {
    const events = [
      work(T0, "s1", "STY-1"),
      work(T0, "s2", "STY-2"),
      work(T0 + 10 * MIN, "s1", "STY-1"),
      work(T0 + 10 * MIN, "s2", "STY-2"),
    ];
    const segs = buildSegments(events, opts());
    expect(segs.reduce((sum, s) => sum + (s.end - s.start), 0)).toBe(10 * MIN);
    const total = [...secondsByKey(segs).values()].reduce((a, b) => a + b, 0);
    expect(total).toBe(600);
  });

  test("overlapping segments in secondsByKey split their overlap evenly", () => {
    const base = { sid: "s", repo: "demo", branch: "STY-1" };
    const segs = [
      { ...base, key: "STY-1", start: T0, end: T0 + 10 * MIN },
      { ...base, key: "STY-2", start: T0, end: T0 + 10 * MIN },
    ];
    const secs = secondsByKey(segs);
    expect(secs.get("STY-1")).toBe(300);
    expect(secs.get("STY-2")).toBe(300);
  });

  test("sessions without a repo are auxiliary", () => {
    const events: Ev[] = [
      { t: T0, ev: "UserPromptSubmit", sid: "chat", repo: null, branch: null },
      { t: T0 + 5 * MIN, ev: "Stop", sid: "chat", repo: null, branch: null },
    ];
    expect(buildSegments(events, opts())).toEqual([]);
  });

  test("SessionEnd does not switch the key but keeps the timeline alive", () => {
    const events: Ev[] = [
      work(T0, "s1", "STY-1"),
      work(T0 + 5 * MIN, "s1", "STY-1"),
      { t: T0 + 10 * MIN, ev: "SessionEnd", sid: "s2", repo: "other", branch: "STY-9" },
      work(T0 + 12 * MIN, "s1", "STY-1"),
    ];
    const segs = buildSegments(events, opts());
    expect(segs.map((s) => s.key)).toEqual(["STY-1", "STY-1", "STY-1"]);
  });
});

describe("overrides, merge, drop", () => {
  const events = [work(T0, "s1", "STY-1"), work(T0 + 10 * MIN, "s1", "STY-1"), work(T0 + 20 * MIN, "s1", "STY-1")];

  test("override reassigns a time window and exclude removes it", () => {
    const reassigned = summarize(events, opts({ overrides: [{ from: T0, to: T0 + 10 * MIN, key: "STY-9" }] }));
    expect(reassigned).toEqual([
      { key: "STY-1", seconds: 600, minutes: 10, days: ["2026-12-10"] },
      { key: "STY-9", seconds: 600, minutes: 10, days: ["2026-12-10"] },
    ]);
    const excluded = summarize(events, opts({ overrides: [{ from: T0, to: T0 + 10 * MIN, key: "exclude" }] }));
    expect(excluded).toEqual([{ key: "STY-1", seconds: 600, minutes: 10, days: ["2026-12-10"] }]);
  });

  test("merge moves one key into another only on its date", () => {
    const merged = summarize(events, opts({ merge: [{ date: "2026-12-10", key: "STY-1", to: "STY-2" }] }));
    expect(merged).toEqual([{ key: "STY-2", seconds: 1200, minutes: 20, days: ["2026-12-10"] }]);
    const otherDay = summarize(events, opts({ merge: [{ date: "2026-12-11", key: "STY-1", to: "STY-2" }] }));
    expect(otherDay[0]!.key).toBe("STY-1");
  });

  test("drop removes a key on its date", () => {
    expect(summarize(events, opts({ drop: [{ date: "2026-12-10", key: "STY-1" }] }))).toEqual([]);
    expect(summarize(events, opts({ drop: [{ date: "2026-12-11", key: "STY-1" }] }))).toHaveLength(1);
  });
});

describe("time zone", () => {
  const lateUtc = Date.UTC(2026, 11, 31, 22, 30);

  test("localDay and HH:MM are computed in the configured zone", () => {
    const events = [work(lateUtc, "s1", "STY-1"), work(lateUtc + 10 * MIN, "s1", "STY-1")];

    const minsk = dailyRows(events, opts({ timeZone: "Europe/Minsk" }));
    expect(minsk).toHaveLength(1);
    expect(minsk[0]!.date).toBe("2027-01-01");
    expect(minsk[0]!.activity.start).toBe("01:30");
    expect(minsk[0]!.activity.end).toBe("01:40");

    const utc = dailyRows(events, opts({ timeZone: "UTC" }));
    expect(utc[0]!.date).toBe("2026-12-31");
    expect(utc[0]!.activity.start).toBe("22:30");
  });

  test("merge and drop dates are matched in the configured zone", () => {
    const events = [work(lateUtc, "s1", "STY-1"), work(lateUtc + 10 * MIN, "s1", "STY-1")];
    const merged = summarize(events, opts({ merge: [{ date: "2027-01-01", key: "STY-1", to: "STY-2" }] }));
    expect(merged[0]!.key).toBe("STY-2");
  });
});

describe("formatting helpers", () => {
  test("wholeMinutes rounds up and hoursMinutes formats H:MM", () => {
    expect(wholeMinutes(0)).toBe(0);
    expect(wholeMinutes(0.014)).toBe(1);
    expect(wholeMinutes(60.0001)).toBe(2);
    expect(hoursMinutes(0)).toBe("0:00");
    expect(hoursMinutes(125)).toBe("2:05");
  });
});

describe("optsFromConfig", () => {
  test("reads config.json fields and falls back on defaults", () => {
    const o = optsFromConfig({
      timezone: "Europe/Minsk",
      tracking: { idle_minutes: 20, ticket_keys: ["STY"] },
      overrides: [{ from: "2026-12-06T16:33:00+03:00", to: "2026-12-06T17:31:00+03:00", key: "exclude" }],
      merge: [{ date: "2026-12-07", key: "no-ticket: a", to: "STY-2" }],
      drop: [{ date: "2026-12-08", key: "STY-3" }],
    });
    expect(o.timeZone).toBe("Europe/Minsk");
    expect(o.idleMs).toBe(20 * MIN);
    expect(o.overrides).toHaveLength(1);
    expect(o.merge).toHaveLength(1);
    expect(o.drop).toHaveLength(1);
    expect(o.ticketRe.test("feature/STY-42")).toBe(true);

    const fallback = optsFromConfig(null);
    expect(fallback.idleMs).toBe(30 * MIN);
    expect(fallback.overrides).toEqual([]);
  });
});

describe("timeZoneHistory", () => {
  const SWITCH = Date.parse("2026-12-19T14:03:37.100Z");
  const history = [{ before: SWITCH, timeZone: "Europe/Minsk" }];

  test("moments before the switch use the historic zone and later moments use the base zone", () => {
    const before = [work(Date.parse("2026-12-18T22:30:00Z"), "a", "STY-1"), work(Date.parse("2026-12-18T22:40:00Z"), "a", "STY-1")];
    const after = [work(Date.parse("2026-12-20T22:30:00Z"), "b", "STY-2"), work(Date.parse("2026-12-20T22:40:00Z"), "b", "STY-2")];
    const rows = dailyRows([...before, ...after], {
      idleMs: 20 * MIN,
      ticketRe: ticketRegex(["STY"]),
      timeZone: "Europe/Berlin",
      timeZoneHistory: history,
    });
    expect(rows.map((r) => [r.date, r.key, r.minutes, r.activity.start, r.activity.end])).toEqual([
      ["2026-12-19", "STY-1", 10, "01:30", "01:40"],
      ["2026-12-20", "STY-2", 10, "23:30", "23:40"],
    ]);
  });

  test("merge dates are matched in the zone of the moment", () => {
    const events = [work(Date.parse("2026-12-18T22:30:00Z"), "a", "STY-1"), work(Date.parse("2026-12-18T22:40:00Z"), "a", "STY-1")];
    const merged = dailyRows(events, {
      idleMs: 20 * MIN,
      ticketRe: ticketRegex(["STY"]),
      timeZone: "Europe/Berlin",
      timeZoneHistory: history,
      merge: [{ date: "2026-12-19", key: "STY-1", to: "STY-9" }],
    });
    expect(merged.map((r) => [r.date, r.key, r.minutes])).toEqual([["2026-12-19", "STY-9", 10]]);
  });
});
