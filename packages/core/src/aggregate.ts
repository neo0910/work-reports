// Чистые функции: события -> интервалы активности -> секунды по ключу (тикет или "no-ticket: <компонент>").
// Без LLM и без I/O, чтобы время считалось детерминированно и тестировалось.

export type Ev = {
  t: number; // epoch ms
  ev: string; // SessionStart | UserPromptSubmit | PostToolUse | Stop | SessionEnd
  sid: string;
  cwd?: string | null;
  repo?: string | null;
  branch?: string | null;
  tool?: string;
  file?: string;
  cmd?: string;
  /** first 200 characters of a user prompt (UserPromptSubmit only) */
  prompt?: string;
};

export type Opts = {
  /** Silence across all sessions longer than this is a break and is not counted. */
  idleMs: number;
  ticketRe: RegExp;
  /** Manual reassignment of a time window to another key, from config.json. */
  overrides?: { from: number; to: number; key: string }[];
  /** Per-day reassignment of one key's time to another, so small related pieces are listed together. */
  merge?: { date: string; key: string; to: string }[];
  /** Per-day keys the user removed from the report; they are never counted again. */
  drop?: { date: string; key: string }[];
  /** IANA time zone used to bucket moments into local days and HH:MM, e.g. "Europe/Minsk". Defaults to the runtime zone. */
  timeZone?: string;
  /** Exceptions for moments before a switch: the latest entry with t < before wins, otherwise timeZone applies. */
  timeZoneHistory?: { before: number; timeZone: string }[];
};

function zoneAt(t: number, opts: Opts): string | undefined {
  let chosen: { before: number; timeZone: string } | undefined;
  for (const h of opts.timeZoneHistory ?? []) {
    if (t < h.before && (!chosen || h.before < chosen.before)) chosen = h;
  }
  return chosen?.timeZone ?? opts.timeZone;
}

/** Only known Linear team keys count as tickets, so branch names like "fix/utf-8-bug" are not mistaken for one. */
export function ticketRegex(keys: string[]): RegExp {
  const alt = keys.map((k) => k.replace(/[^A-Za-z0-9]/g, "")).filter(Boolean).join("|");
  return new RegExp(`(?:^|[^A-Za-z0-9])((?:${alt})-\\d+)(?![A-Za-z0-9])`, "i");
}

export const defaults: Opts = {
  idleMs: 30 * 60_000,
  ticketRe: ticketRegex(["ABC"]),
  overrides: [],
  merge: [],
  drop: [],
};

export type Segment = {
  start: number;
  end: number;
  key: string;
  sid: string;
  repo: string | null;
  branch: string | null;
  tool?: string;
  file?: string;
  cmd?: string;
  prompt?: string;
};

export function ticketOf(branch: string | null | undefined, re: RegExp): string | null {
  if (!branch) return null;
  const m = re.exec(branch);
  return m ? m[1].toUpperCase() : null;
}

const COMPONENT_RES = [/(?:^|\/)components\/([^/]+)\//, /(?:^|\/)packages\/([^/]+)\//];

export function componentOf(file: string | undefined): string | null {
  if (!file) return null;
  for (const re of COMPONENT_RES) {
    const m = re.exec(file);
    if (m) return m[1];
  }
  return null;
}

/**
 * One timeline across all sessions. Every pause is counted, unless there was no event in any session for
 * longer than opts.idleMs (a break). A pause goes to the key of the latest work event, so parallel
 * sessions never double the time. SessionStart/SessionEnd keep the timeline alive but do not switch the key:
 * quitting the app closes old sessions that were not being worked on.
 */
export function buildSegments(events: Ev[], opts: Opts = defaults): Segment[] {
  const list = events.filter((e) => e.sid && e.sid !== "manual-t").sort((x, y) => x.t - y.t);
  const isWork = (e: Ev) => !!e.repo && e.ev !== "SessionStart" && e.ev !== "SessionEnd";
  const components = new Map<string, string>();
  const attribute = (e: Ev) => {
    const c = componentOf(e.file);
    if (c) components.set(e.sid, c);
    const key = ticketOf(e.branch, opts.ticketRe) ?? `no-ticket: ${components.get(e.sid) ?? e.repo ?? "unknown"}`;
    return { key, sid: e.sid, repo: e.repo ?? null, branch: e.branch ?? null };
  };

  // Sessions that never touch a git repo (report chats, setup) are auxiliary: their time is not project work.
  const repoSeen = new Set(list.filter((e) => e.repo).map((e) => e.sid));
  const auxiliary = (sid: string) => !repoSeen.has(sid);

  const segments: Segment[] = [];
  const first = list.find(isWork);
  if (!first) return segments;
  let current = attribute(first);
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i];
    if (isWork(a)) current = attribute(a);
    const b = list[i + 1];
    const gap = b.t - a.t;
    if (gap <= 0 || gap > opts.idleMs) continue;
    if (auxiliary(a.sid) || auxiliary(b.sid)) continue;
    const moved = opts.overrides?.find((o) => a.t >= o.from && a.t < o.to);
    if (moved?.key === "exclude") continue; // not billable, e.g. work on the report tool itself
    const own = moved?.key ?? current.key;
    const day = localDay(a.t, zoneAt(a.t, opts));
    const merged = opts.merge?.find((m) => m.key === own && m.date === day);
    const key = merged?.to ?? own;
    if (opts.drop?.some((d) => d.key === key && d.date === day)) continue;
    segments.push({ start: a.t, end: b.t, ...current, key, tool: a.tool, file: a.file, cmd: a.cmd, prompt: a.prompt });
  }
  return segments;
}

/** Параллельные сессии не должны удваивать время: перекрытие делится поровну между активными сегментами. */
export function secondsByKey(segments: Segment[]): Map<string, number> {
  type Point = { t: number; open: boolean; i: number };
  const points: Point[] = [];
  segments.forEach((s, i) => {
    points.push({ t: s.start, open: true, i });
    points.push({ t: s.end, open: false, i });
  });
  points.sort((p, q) => p.t - q.t || Number(p.open) - Number(q.open)); // закрытия раньше открытий при равном t

  const result = new Map<string, number>();
  const active = new Set<number>();
  let prev = 0;
  for (const p of points) {
    if (active.size > 0 && p.t > prev) {
      const share = (p.t - prev) / 1000 / active.size;
      for (const i of active) {
        const k = segments[i].key;
        result.set(k, (result.get(k) ?? 0) + share);
      }
    }
    prev = p.t;
    if (p.open) active.add(p.i);
    else active.delete(p.i);
  }
  return result;
}

/** Whole minutes are the smallest unit, rounded up. The user rounds the invoice by hand. */
export function wholeMinutes(seconds: number): number {
  const minutes = Math.ceil(seconds / 60 - 1e-9);
  return minutes === 0 ? 0 : minutes; // avoid -0 for empty days
}

export function hoursMinutes(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

export type Row = { key: string; seconds: number; minutes: number; days: string[] };
export type Activity = {
  /** local HH:MM of the first and last tracked moment of this key on this day */
  start: string;
  end: string;
  sessions: number;
  edits: number;
  reads: number;
  /** most edited files, paths relative to the repo root */
  edited: { file: string; count: number }[];
  /** components or directories, ordered by edits */
  areas: { name: string; edits: number }[];
  /** git/gh commands, unique, truncated */
  commands: string[];
  /** user prompt beginnings, unique, in order */
  prompts: string[];
  /** counts of grouped tool use: shell, linear, browser, figma, other */
  tools: Record<string, number>;
};

export type DailyRow = {
  month: string;
  date: string;
  key: string;
  seconds: number;
  minutes: number;
  repos: string[];
  branches: string[];
  activity: Activity;
};

const EDIT_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const READ_TOOLS = new Set(["Read", "Glob", "Grep"]);

function toolGroup(tool: string): string | null {
  if (EDIT_TOOLS.has(tool) || READ_TOOLS.has(tool)) return null; // counted separately
  if (tool === "Bash") return "shell";
  if (/linear/i.test(tool)) return "linear";
  if (/browser|playwright|chrome/i.test(tool)) return "browser";
  if (/figma/i.test(tool)) return "figma";
  if (/^(ToolSearch|Skill|AskUserQuestion|ExitPlanMode|TaskCreate|TaskUpdate)$|^mcp__ccd_/.test(tool)) return null; // plumbing, not work
  return "other";
}

/** Component name when the path has one, otherwise the first two directories (or "(root)"). */
export function areaOf(file: string): string {
  const c = componentOf(file);
  if (c) return c;
  const parts = file.split("/");
  if (parts.length === 1) return "(root)";
  return parts.slice(0, Math.min(2, parts.length - 1)).join("/");
}

type ZoneFormatters = { day: Intl.DateTimeFormat; time: Intl.DateTimeFormat };
const formatters = new Map<string, ZoneFormatters>();

function formattersFor(timeZone: string): ZoneFormatters {
  let f = formatters.get(timeZone);
  if (!f) {
    f = {
      day: new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }),
      time: new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    };
    formatters.set(timeZone, f);
  }
  return f;
}

function hhmm(t: number, timeZone?: string): string {
  if (timeZone) return formattersFor(timeZone).time.format(t);
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function activityOf(segs: Segment[], opts: Opts): Activity {
  const edited = new Map<string, number>();
  const areas = new Map<string, number>();
  const commands = new Set<string>();
  const prompts = new Set<string>();
  const tools: Record<string, number> = {};
  let reads = 0;
  let edits = 0;
  for (const s of segs) {
    if (s.tool) {
      if (EDIT_TOOLS.has(s.tool)) {
        // files outside the repo (e.g. plan notes under ../..) are not project work
        if (s.file && !s.file.startsWith("..")) {
          edits++;
          edited.set(s.file, (edited.get(s.file) ?? 0) + 1);
          const a = areaOf(s.file);
          areas.set(a, (areas.get(a) ?? 0) + 1);
        }
      } else if (READ_TOOLS.has(s.tool)) reads++;
      else {
        const g = toolGroup(s.tool);
        if (g) tools[g] = (tools[g] ?? 0) + 1;
      }
    }
    if (s.cmd) commands.add(s.cmd);
    if (s.prompt) prompts.add(s.prompt);
  }
  const top = <T>(m: Map<string, number>, n: number, f: (k: string, v: number) => T) =>
    [...m.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, n).map(([k, v]) => f(k, v));
  const minStart = Math.min(...segs.map((s) => s.start));
  const maxEnd = Math.max(...segs.map((s) => s.end));
  return {
    start: hhmm(minStart, zoneAt(minStart, opts)),
    end: hhmm(maxEnd, zoneAt(maxEnd, opts)),
    sessions: new Set(segs.map((s) => s.sid)).size,
    edits,
    reads,
    edited: top(edited, 8, (file, count) => ({ file, count })),
    areas: top(areas, 6, (name, e) => ({ name, edits: e })),
    commands: [...commands].slice(0, 6),
    prompts: [...prompts].slice(0, 30),
    tools,
  };
}

function localDay(t: number, timeZone?: string): string {
  if (timeZone) return formattersFor(timeZone).day.format(t);
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Seconds per (day, key). Overlap is resolved inside each day; a segment belongs to the day it starts. */
export function dailyRows(events: Ev[], opts: Opts = defaults): DailyRow[] {
  const segs = buildSegments(events, opts);
  const byDay = new Map<string, Segment[]>();
  for (const s of segs) {
    const day = localDay(s.start, zoneAt(s.start, opts));
    (byDay.get(day) ?? byDay.set(day, []).get(day)!).push(s);
  }
  const out: DailyRow[] = [];
  for (const [day, daySegs] of byDay) {
    const secs = secondsByKey(daySegs);
    for (const [key, seconds] of secs) {
      const mine = daySegs.filter((s) => s.key === key);
      out.push({
        month: day.slice(0, 7),
        date: day,
        key,
        seconds,
        minutes: wholeMinutes(seconds),
        repos: [...new Set(mine.map((s) => s.repo).filter((x): x is string => !!x))].sort(),
        branches: [...new Set(mine.map((s) => s.branch).filter((x): x is string => !!x))].sort(),
        activity: activityOf(mine, opts),
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key, "en", { numeric: true }));
}

export function summarize(events: Ev[], opts: Opts = defaults): Row[] {
  const totals = new Map<string, { seconds: number; minutes: number; days: Set<string> }>();
  for (const r of dailyRows(events, opts)) {
    const t = totals.get(r.key) ?? totals.set(r.key, { seconds: 0, minutes: 0, days: new Set() }).get(r.key)!;
    t.seconds += r.seconds;
    t.minutes += r.minutes; // sum of the daily values, so month and daily reports always agree
    t.days.add(r.date);
  }
  return [...totals.entries()]
    .map(([key, t]) => ({ key, seconds: t.seconds, minutes: t.minutes, days: [...t.days].sort() }))
    .sort((a, b) => a.key.localeCompare(b.key, "en", { numeric: true }));
}
