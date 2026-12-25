import { defaults, ticketRegex, type Opts } from "./aggregate.ts";
import { configSchema } from "./schemas.ts";

/** Builds pure aggregation options from a parsed config.json. Invalid input falls back to defaults. */
export function optsFromConfig(raw: unknown, timeZone?: string): Opts {
  const parsed = configSchema.safeParse(raw);
  if (!parsed.success) return { ...defaults };
  const config = parsed.data;
  const t = config.tracking ?? {};
  return {
    merge: config.merge ?? [],
    drop: config.drop ?? [],
    overrides: (config.overrides ?? []).map((o) => ({ from: Date.parse(o.from), to: Date.parse(o.to), key: o.key })),
    idleMs: t.idle_minutes ? t.idle_minutes * 60_000 : defaults.idleMs,
    ticketRe: Array.isArray(t.ticket_keys) && t.ticket_keys.length ? ticketRegex(t.ticket_keys) : defaults.ticketRe,
    timeZone: timeZone ?? config.timezone,
    timeZoneHistory: (config.timezone_history ?? [])
      .map((h) => ({ before: Date.parse(h.before), timeZone: h.timezone }))
      .filter((h) => Number.isFinite(h.before)),
  };
}
