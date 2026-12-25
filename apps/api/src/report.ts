import { and, eq, gte, lte, sql as dsql } from "drizzle-orm";
import {
  componentOf,
  dailyRows,
  optsFromConfig,
  ticketOf,
  type Activity,
  type Ev,
} from "@work-reports/core";
import { db } from "./db.ts";
import { config as configTable, dailyEntries, events, keyMeta, monthKeys, months } from "./db/schema.ts";
import { billingTotals, generateMonthlyNotes, round2, shippingCentsFromUsd } from "./report-logic.ts";

const HOUR = 3_600_000;
const DEFAULT_TIME_ZONE = "Europe/Minsk";

export async function getConfigData(): Promise<Record<string, unknown>> {
  const rows = await db.select().from(configTable).where(eq(configTable.id, 1)).limit(1);
  return rows[0]?.data ?? {};
}

export async function saveConfigData(data: Record<string, unknown>): Promise<void> {
  await db
    .insert(configTable)
    .values({ id: 1, data, updatedAt: new Date() })
    .onConflictDoUpdate({ target: configTable.id, set: { data, updatedAt: new Date() } });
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

export async function getMonthStatus(month: string) {
  const rows = await db.select().from(months).where(eq(months.month, month)).limit(1);
  return rows[0] ?? null;
}

export async function computeMonthReport(month: string): Promise<MonthReport> {
  const config = await getConfigData();
  const timeZone = timeZoneOf(config);
  const opts = optsFromConfig(config, timeZone);
  const rate = typeof config.rate_usd_per_hour === "number" ? config.rate_usd_per_hour : 0;

  const { start, end } = monthRange(month);
  const eventRows = await db
    .select()
    .from(events)
    .where(and(gte(events.t, start), lte(events.t, end)))
    .orderBy(events.t);
  const evs: Ev[] = eventRows.map((e) => ({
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

  const tracked = dailyRows(evs, opts).filter((r) => r.month === month);
  const manualRows = await db
    .select()
    .from(dailyEntries)
    .where(and(gte(dailyEntries.date, `${month}-01`), lte(dailyEntries.date, `${month}-31`)));
  const metaRows = await db.select().from(keyMeta);
  const notesRows = await db.select().from(monthKeys).where(eq(monthKeys.month, month));
  const monthRow = await getMonthStatus(month);

  const metaByKey = new Map(metaRows.map((m) => [m.key, m]));
  const notesByKey = new Map(notesRows.map((m) => [m.key, m.notes]));
  const manualByCell = new Map(manualRows.map((m) => [`${m.date}|${m.key}`, m]));

  type Acc = { trackedMinutes: number; manualMinutes: number };
  const byKey = new Map<string, Acc>();
  const addMinutes = (key: string, field: keyof Acc, minutes: number) => {
    const acc = byKey.get(key) ?? { trackedMinutes: 0, manualMinutes: 0 };
    acc[field] += minutes;
    byKey.set(key, acc);
  };

  for (const mk of notesRows) {
    if (mk.manualMinutes) addMinutes(mk.key, "manualMinutes", mk.manualMinutes);
  }

  const daily: ReportDaily[] = [];
  const seenCells = new Set<string>();
  for (const r of tracked) {
    const cell = `${r.date}|${r.key}`;
    seenCells.add(cell);
    const manual = manualByCell.get(cell);
    const manualMinutes = manual?.manualMinutes ?? 0;
    const billedMinutes = r.minutes + manualMinutes;
    addMinutes(r.key, "trackedMinutes", r.minutes);
    addMinutes(r.key, "manualMinutes", manualMinutes);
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
    if (seenCells.has(cell)) continue;
    addMinutes(m.key, "manualMinutes", m.manualMinutes);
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
      const acc = byKey.get(key) ?? { trackedMinutes: 0, manualMinutes: 0 };
      const billedMinutes = acc.trackedMinutes + acc.manualMinutes;
      const meta = metaByKey.get(key);
      return {
        key,
        title: meta?.title || key,
        description: meta?.description || "",
        trackedMinutes: acc.trackedMinutes,
        manualMinutes: acc.manualMinutes,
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
      generatedNotes: row.generatedNotes ?? generated.get(row.key) ?? "",
    })),
  };
}

export async function getMonthReport(month: string): Promise<MonthReport> {
  const row = await getMonthStatus(month);
  if (row && row.status !== "open" && row.snapshot) return normalizeStoredReport(row.snapshot as MonthReport);
  return computeMonthReport(month);
}

export async function updateMonthShipping(month: string, shippingUsd: number): Promise<void> {
  const now = new Date();
  const shippingCents = shippingCentsFromUsd(shippingUsd);
  await db
    .insert(months)
    .values({ month, status: "open", shippingCents, updatedAt: now })
    .onConflictDoUpdate({ target: months.month, set: { shippingCents, updatedAt: now } });
}

export async function lockMonth(month: string, invoiceNumber?: string): Promise<MonthReport> {
  const report = await computeMonthReport(month);
  const locked: MonthReport = { ...report, status: "locked", invoiceNumber: invoiceNumber ?? report.invoiceNumber };
  const now = new Date();
  await db
    .insert(months)
    .values({ month, status: "locked", invoiceNumber: locked.invoiceNumber, lockedAt: now, snapshot: locked, updatedAt: now })
    .onConflictDoUpdate({
      target: months.month,
      set: { status: "locked", invoiceNumber: locked.invoiceNumber, lockedAt: now, snapshot: locked, updatedAt: now },
    });
  return locked;
}

export async function unlockMonth(month: string): Promise<MonthReport> {
  const now = new Date();
  await db
    .insert(months)
    .values({ month, status: "open", invoiceNumber: null, lockedAt: null, snapshot: null, updatedAt: now })
    .onConflictDoUpdate({
      target: months.month,
      set: { status: "open", invoiceNumber: null, lockedAt: null, snapshot: null, updatedAt: now },
    });
  return computeMonthReport(month);
}

export async function isMonthLocked(month: string): Promise<boolean> {
  const row = await getMonthStatus(month);
  return !!row && row.status !== "open";
}

export async function listMonths(): Promise<{ month: string; status: string }[]> {
  const [bounds] = await db
    .select({ min: dsql<number | null>`min(${events.t})`, max: dsql<number | null>`max(${events.t})` })
    .from(events);
  const statusRows = await db.select({ month: months.month, status: months.status }).from(months);
  const statusByMonth = new Map(statusRows.map((r) => [r.month, r.status]));
  const set = new Set<string>([...statusRows.map((r) => r.month)]);
  if (bounds?.min != null && bounds.max != null) {
    const config = await getConfigData();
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

function zoneDayFormatter(timeZone: string): { day: (t: number) => string } {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  return { day: (t) => fmt.format(t) };
}

/** Auto drafts for keys that appear in freshly ingested events; never overwrites existing rows. */
export async function draftKeyMeta(newEvents: Ev[]): Promise<void> {
  const config = await getConfigData();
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
    .values([...drafts.entries()].map(([key, description]) => ({ key, title: key, description, source: "auto" })))
    .onConflictDoNothing();
}
