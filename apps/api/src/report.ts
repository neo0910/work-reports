import { and, eq, gte, lte, sql as dsql } from "drizzle-orm";
import {
  buildSegments,
  componentOf,
  dailyRows,
  optsFromConfig,
  ticketOf,
  type Activity,
  type Ev,
  type Opts,
} from "@work-reports/core";
import { db } from "./db.ts";
import { config as configTable, dailyEntries, events, keyMeta, monthKeys, months } from "./db/schema.ts";
import {
  billingTotals,
  droppedCellSet,
  generateMonthlyNotes,
  manualMinutesBreakdown,
  round2,
  shippingCentsFromUsd,
  storedManualMinutesBreakdown,
} from "./report-logic.ts";

const HOUR = 3_600_000;
const DEFAULT_TIME_ZONE = "Europe/Minsk";

export async function getConfigData(userId: string): Promise<Record<string, unknown>> {
  const rows = await db.select().from(configTable).where(eq(configTable.userId, userId)).limit(1);
  return rows[0]?.data ?? {};
}

export async function saveConfigData(userId: string, data: Record<string, unknown>): Promise<void> {
  await db
    .insert(configTable)
    .values({ userId, data, updatedAt: new Date() })
    .onConflictDoUpdate({ target: configTable.userId, set: { data, updatedAt: new Date() } });
}

export function timeZoneOf(config: Record<string, unknown>): string {
  return typeof config.timezone === "string" && config.timezone ? config.timezone : DEFAULT_TIME_ZONE;
}

export function monthRange(month: string): { start: number; end: number } {
  const [year, mon] = month.split("-").map(Number) as [number, number];
  return { start: Date.UTC(year, mon - 1, 1) - 36 * HOUR, end: Date.UTC(year, mon, 1) + 36 * HOUR };
}

export type ReportRow = {
  key: string;
  title: string;
  description: string;
  trackedMinutes: number;
  dailyManualMinutes: number;
  monthManualMinutes: number;
  manualMinutes: number;
  billedMinutes: number;
  hours: string;
  amountUsd: number;
  notes: string;
  generatedNotes: string;
};

export type ReportDaily = {
  date: string;
  key: string;
  trackedMinutes: number;
  manualMinutes: number;
  billedMinutes: number;
  amountUsd: number;
  description: string;
  repos: string[];
  branches: string[];
  activity?: Activity;
};

export type MonthReport = {
  month: string;
  status: "open" | "locked" | "invoiced";
  invoiceNumber: string | null;
  lockedAt: string | null;
  rateUsdPerHour: number;
  totals: {
    trackedMinutes: number;
    manualMinutes: number;
    billedMinutes: number;
    amountUsd: number;
    shippingUsd: number;
    totalUsd: number;
  };
  rows: ReportRow[];
  daily: ReportDaily[];
};

function hours(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

export async function getMonthStatus(userId: string, month: string) {
  const rows = await db
    .select()
    .from(months)
    .where(and(eq(months.userId, userId), eq(months.month, month)))
    .limit(1);
  return rows[0] ?? null;
}

function zoneDayFormatter(timeZone: string): { day: (t: number) => string } {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  return { day: (t) => fmt.format(t) };
}

function zoneAt(t: number, opts: Opts): string | undefined {
  let chosen: { before: number; timeZone: string } | undefined;
  for (const h of opts.timeZoneHistory ?? []) {
    if (t < h.before && (!chosen || h.before < chosen.before)) chosen = h;
  }
  return chosen?.timeZone ?? opts.timeZone;
}

function localDay(t: number, timeZone?: string): string {
  return zoneDayFormatter(timeZone ?? DEFAULT_TIME_ZONE).day(t);
}

function eventRowsToEvs(rows: (typeof events.$inferSelect)[]): Ev[] {
  return rows.map((e) => ({
    t: Number(e.t),
    ev: e.ev,
    sid: e.sid,
    cwd: e.cwd,
    repo: e.repo,
    branch: e.branch,
    tool: e.tool ?? undefined,
    file: e.file ?? undefined,
    cmd: e.cmd ?? undefined,
    prompt: e.prompt ?? undefined,
  }));
}

export async function computeMonthReport(userId: string, month: string): Promise<MonthReport> {
  const config = await getConfigData(userId);
  const timeZone = timeZoneOf(config);
  const opts = optsFromConfig(config, timeZone);
  const rate = typeof config.rate_usd_per_hour === "number" ? config.rate_usd_per_hour : 0;

  const { start, end } = monthRange(month);
  const eventRows = await db
    .select()
    .from(events)
    .where(and(eq(events.userId, userId), gte(events.t, start), lte(events.t, end)))
    .orderBy(events.t);
  const evs = eventRowsToEvs(eventRows);

  const tracked = dailyRows(evs, opts).filter((r) => r.month === month);
  const manualRows = await db
    .select()
    .from(dailyEntries)
    .where(and(eq(dailyEntries.userId, userId), gte(dailyEntries.date, `${month}-01`), lte(dailyEntries.date, `${month}-31`)));
  const metaRows = await db.select().from(keyMeta).where(eq(keyMeta.userId, userId));
  const notesRows = await db
    .select()
    .from(monthKeys)
    .where(and(eq(monthKeys.userId, userId), eq(monthKeys.month, month)));
  const monthRow = await getMonthStatus(userId, month);

  const metaByKey = new Map(metaRows.map((m) => [m.key, m]));
  const notesByKey = new Map(notesRows.map((m) => [m.key, m.notes]));
  const manualByCell = new Map(manualRows.map((m) => [`${m.date}|${m.key}`, m]));
  const droppedCells = droppedCellSet(opts.drop);

  type Acc = { trackedMinutes: number; dailyManualMinutes: number; monthManualMinutes: number };
  const byKey = new Map<string, Acc>();
  const addMinutes = (key: string, field: keyof Acc, minutes: number) => {
    const acc = byKey.get(key) ?? { trackedMinutes: 0, dailyManualMinutes: 0, monthManualMinutes: 0 };
    acc[field] += minutes;
    byKey.set(key, acc);
  };

  for (const mk of notesRows) {
    if (mk.manualMinutes) addMinutes(mk.key, "monthManualMinutes", mk.manualMinutes);
  }

  const daily: ReportDaily[] = [];
  const seenCells = new Set<string>();
  for (const r of tracked) {
    const cell = `${r.date}|${r.key}`;
    if (droppedCells.has(cell)) continue;
    seenCells.add(cell);
    const manual = manualByCell.get(cell);
    const manualMinutes = manual?.manualMinutes ?? 0;
    const billedMinutes = r.minutes + manualMinutes;
    addMinutes(r.key, "trackedMinutes", r.minutes);
    addMinutes(r.key, "dailyManualMinutes", manualMinutes);
    daily.push({
      date: r.date,
      key: r.key,
      trackedMinutes: r.minutes,
      manualMinutes,
      billedMinutes,
      amountUsd: round2((billedMinutes / 60) * rate),
      description: manual?.description || metaByKey.get(r.key)?.description || "",
      repos: r.repos,
      branches: r.branches,
      activity: r.activity,
    });
  }
  for (const m of manualRows) {
    const cell = `${m.date}|${m.key}`;
    if (seenCells.has(cell) || droppedCells.has(cell)) continue;
    addMinutes(m.key, "dailyManualMinutes", m.manualMinutes);
    daily.push({
      date: m.date,
      key: m.key,
      trackedMinutes: 0,
      manualMinutes: m.manualMinutes,
      billedMinutes: m.manualMinutes,
      amountUsd: round2((m.manualMinutes / 60) * rate),
      description: m.description || metaByKey.get(m.key)?.description || "",
      repos: [],
      branches: [],
    });
  }
  daily.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key, "en", { numeric: true }));
  const generatedNotes = generateMonthlyNotes(daily);

  const keys = new Set<string>([...byKey.keys(), ...notesByKey.keys(), ...generatedNotes.keys()]);
  const rows: ReportRow[] = [...keys]
    .map((key) => {
      const acc = byKey.get(key) ?? { trackedMinutes: 0, dailyManualMinutes: 0, monthManualMinutes: 0 };
      const manual = manualMinutesBreakdown(acc.dailyManualMinutes, acc.monthManualMinutes);
      const billedMinutes = acc.trackedMinutes + manual.manualMinutes;
      const meta = metaByKey.get(key);
      return {
        key,
        title: meta?.title || key,
        description: meta?.description || "",
        trackedMinutes: acc.trackedMinutes,
        ...manual,
        billedMinutes,
        hours: hours(billedMinutes),
        amountUsd: round2((billedMinutes / 60) * rate),
        notes: notesByKey.get(key) ?? "",
        generatedNotes: generatedNotes.get(key) ?? "",
      };
    })
    .filter((r) => r.billedMinutes !== 0 || r.notes || r.generatedNotes)
    .sort((a, b) => a.key.localeCompare(b.key, "en", { numeric: true }));

  const minutes = rows.reduce(
    (t, r) => ({
      trackedMinutes: t.trackedMinutes + r.trackedMinutes,
      manualMinutes: t.manualMinutes + r.manualMinutes,
      billedMinutes: t.billedMinutes + r.billedMinutes,
    }),
    { trackedMinutes: 0, manualMinutes: 0, billedMinutes: 0 },
  );
  const money = billingTotals(minutes.billedMinutes, rate, monthRow?.shippingCents ?? 0);

  return {
    month,
    status: (monthRow?.status as MonthReport["status"]) ?? "open",
    invoiceNumber: monthRow?.invoiceNumber ?? null,
    lockedAt: monthRow?.lockedAt ? monthRow.lockedAt.toISOString() : null,
    rateUsdPerHour: rate,
    totals: { ...minutes, ...money },
    rows,
    daily,
  };
}

function normalizeStoredReport(report: MonthReport): MonthReport {
  const generated = generateMonthlyNotes(report.daily ?? []);
  const shippingUsd = typeof report.totals.shippingUsd === "number" ? report.totals.shippingUsd : 0;
  const totalUsd =
    typeof report.totals.totalUsd === "number" ? report.totals.totalUsd : round2(report.totals.amountUsd + shippingUsd);
  return {
    ...report,
    totals: { ...report.totals, shippingUsd, totalUsd },
    rows: report.rows.map((row) => ({
      ...row,
      ...storedManualMinutesBreakdown(row),
      generatedNotes: row.generatedNotes ?? generated.get(row.key) ?? "",
    })),
  };
}

export async function getMonthReport(userId: string, month: string): Promise<MonthReport> {
  const row = await getMonthStatus(userId, month);
  if (row && row.status !== "open" && row.snapshot) return normalizeStoredReport(row.snapshot as MonthReport);
  return computeMonthReport(userId, month);
}

export async function updateMonthShipping(userId: string, month: string, shippingUsd: number): Promise<void> {
  const now = new Date();
  const shippingCents = shippingCentsFromUsd(shippingUsd);
  await db
    .insert(months)
    .values({ userId, month, status: "open", shippingCents, updatedAt: now })
    .onConflictDoUpdate({ target: [months.userId, months.month], set: { shippingCents, updatedAt: now } });
}

export async function lockMonth(userId: string, month: string, invoiceNumber?: string): Promise<MonthReport> {
  const report = await computeMonthReport(userId, month);
  const locked: MonthReport = { ...report, status: "locked", invoiceNumber: invoiceNumber ?? report.invoiceNumber };
  const now = new Date();
  await db
    .insert(months)
    .values({ userId, month, status: "locked", invoiceNumber: locked.invoiceNumber, lockedAt: now, snapshot: locked, updatedAt: now })
    .onConflictDoUpdate({
      target: [months.userId, months.month],
      set: { status: "locked", invoiceNumber: locked.invoiceNumber, lockedAt: now, snapshot: locked, updatedAt: now },
    });
  return locked;
}

export async function unlockMonth(userId: string, month: string): Promise<MonthReport> {
  const now = new Date();
  await db
    .insert(months)
    .values({ userId, month, status: "open", invoiceNumber: null, lockedAt: null, snapshot: null, updatedAt: now })
    .onConflictDoUpdate({
      target: [months.userId, months.month],
      set: { status: "open", invoiceNumber: null, lockedAt: null, snapshot: null, updatedAt: now },
    });
  return computeMonthReport(userId, month);
}

export async function isMonthLocked(userId: string, month: string): Promise<boolean> {
  const row = await getMonthStatus(userId, month);
  return !!row && row.status !== "open";
}

export async function listMonths(userId: string): Promise<{ month: string; status: string }[]> {
  const [bounds] = await db
    .select({ min: dsql<number | null>`min(${events.t})`, max: dsql<number | null>`max(${events.t})` })
    .from(events)
    .where(eq(events.userId, userId));
  const statusRows = await db.select({ month: months.month, status: months.status }).from(months).where(eq(months.userId, userId));
  const statusByMonth = new Map(statusRows.map((r) => [r.month, r.status]));
  const set = new Set<string>([...statusRows.map((r) => r.month)]);
  if (bounds?.min != null && bounds.max != null) {
    const config = await getConfigData(userId);
    const { day } = zoneDayFormatter(timeZoneOf(config));
    const start = day(Number(bounds.min));
    const end = day(Number(bounds.max));
    let [y, m] = start.split("-").map(Number) as [number, number];
    const [ey, em] = end.split("-").map(Number) as [number, number];
    while (y < ey || (y === ey && m <= em)) {
      set.add(`${y}-${String(m).padStart(2, "0")}`);
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }
  }
  return [...set].sort().reverse().map((month) => ({ month, status: statusByMonth.get(month) ?? "open" }));
}

export async function draftKeyMeta(userId: string, newEvents: Ev[]): Promise<void> {
  const config = await getConfigData(userId);
  const opts = optsFromConfig(config, timeZoneOf(config));
  const drafts = new Map<string, string>();
  for (const e of newEvents) {
    if (!e.repo || e.ev === "SessionStart" || e.ev === "SessionEnd") continue;
    const key = ticketOf(e.branch, opts.ticketRe) ?? `no-ticket: ${componentOf(e.file) ?? e.repo}`;
    if (!drafts.has(key)) drafts.set(key, e.prompt ?? "");
  }
  if (drafts.size === 0) return;
  await db
    .insert(keyMeta)
    .values([...drafts.entries()].map(([key, description]) => ({ userId, key, title: key, description, source: "auto" })))
    .onConflictDoNothing();
}

export async function pendingDescriptions(userId: string, month: string) {
  const report = await getMonthReport(userId, month);
  const entries = await db
    .select()
    .from(dailyEntries)
    .where(and(eq(dailyEntries.userId, userId), gte(dailyEntries.date, `${month}-01`), lte(dailyEntries.date, `${month}-31`)));
  const described = new Set(entries.filter((entry) => entry.description.trim()).map((entry) => `${entry.date}|${entry.key}`));
  return report.daily
    .filter((row) => row.trackedMinutes > 0 && !described.has(`${row.date}|${row.key}`))
    .map((row) => ({
      date: row.date,
      key: row.key,
      trackedMinutes: row.trackedMinutes,
      repos: row.repos,
      branches: row.branches,
      fallbackDescription: row.description,
    }));
}

export async function getDayContext(userId: string, date: string, key: string) {
  const config = await getConfigData(userId);
  const timeZone = timeZoneOf(config);
  const opts = optsFromConfig(config, timeZone);
  const month = date.slice(0, 7);
  const { start, end } = monthRange(month);
  const rows = await db
    .select()
    .from(events)
    .where(and(eq(events.userId, userId), gte(events.t, start), lte(events.t, end)))
    .orderBy(events.t);
  const evs = eventRowsToEvs(rows);
  const segments = buildSegments(evs, opts);
  const mine = segments.filter((s) => localDay(s.start, zoneAt(s.start, opts)) === date && s.key === key);
  const trackedRow = dailyRows(evs, opts).find((r) => r.date === date && r.key === key);
  const bySession = new Map<
    string,
    { sid: string; start: number; end: number; repo: string | null; branches: Set<string>; prompts: string[]; files: Map<string, number>; tools: Set<string>; commands: Set<string> }
  >();
  for (const s of mine) {
    const acc = bySession.get(s.sid) ?? {
      sid: s.sid,
      start: s.start,
      end: s.end,
      repo: s.repo,
      branches: new Set<string>(),
      prompts: [],
      files: new Map<string, number>(),
      tools: new Set<string>(),
      commands: new Set<string>(),
    };
    acc.start = Math.min(acc.start, s.start);
    acc.end = Math.max(acc.end, s.end);
    if (s.branch) acc.branches.add(s.branch);
    if (s.prompt && !acc.prompts.includes(s.prompt)) acc.prompts.push(s.prompt);
    if (s.tool) acc.tools.add(s.tool);
    if (s.file) acc.files.set(s.file, (acc.files.get(s.file) ?? 0) + 1);
    if (s.cmd) acc.commands.add(s.cmd.slice(0, 200));
    bySession.set(s.sid, acc);
  }
  const fmtTime = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const sessions = [...bySession.values()]
    .sort((a, b) => a.start - b.start)
    .map((s) => ({
      sid: s.sid,
      start: new Date(s.start).toISOString(),
      end: new Date(s.end).toISOString(),
      window: `${fmtTime.format(s.start)}–${fmtTime.format(s.end)}`,
      repo: s.repo,
      branches: [...s.branches],
      prompts: s.prompts.slice(0, 20),
      files: [...s.files.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([file, count]) => ({ file, count })),
      tools: [...s.tools].sort(),
      commands: [...s.commands].slice(0, 10),
    }));
  return {
    date,
    key,
    trackedMinutes: trackedRow?.minutes ?? 0,
    window: mine.length ? `${fmtTime.format(Math.min(...mine.map((s) => s.start)))}–${fmtTime.format(Math.max(...mine.map((s) => s.end)))}` : null,
    sessions,
  };
}
