import type { Activity } from "@work-reports/core";

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function shippingCentsFromUsd(shippingUsd: number): number {
  return Math.round(shippingUsd * 100);
}

export function droppedCellSet(drop: readonly { date: string; key: string }[] | undefined): Set<string> {
  return new Set((drop ?? []).map((rule) => `${rule.date}|${rule.key}`));
}

export type ManualMinutesBreakdown = {
  dailyManualMinutes: number;
  monthManualMinutes: number;
  manualMinutes: number;
};

export function manualMinutesBreakdown(dailyManualMinutes: number, monthManualMinutes: number): ManualMinutesBreakdown {
  return {
    dailyManualMinutes,
    monthManualMinutes,
    manualMinutes: dailyManualMinutes + monthManualMinutes,
  };
}

export function storedManualMinutesBreakdown(row: {
  manualMinutes?: number;
  dailyManualMinutes?: number;
  monthManualMinutes?: number;
}): ManualMinutesBreakdown {
  const total = row.manualMinutes ?? 0;
  const dailyManualMinutes =
    row.dailyManualMinutes ?? (row.monthManualMinutes === undefined ? 0 : total - row.monthManualMinutes);
  const monthManualMinutes = row.monthManualMinutes ?? total - dailyManualMinutes;
  return manualMinutesBreakdown(dailyManualMinutes, monthManualMinutes);
}

export function billingTotals(billedMinutes: number, rateUsdPerHour: number, shippingCents: number) {
  const amountUsd = round2((billedMinutes / 60) * rateUsdPerHour);
  const shippingUsd = shippingCents / 100;
  return {
    amountUsd,
    shippingUsd,
    totalUsd: round2(amountUsd + shippingUsd),
  };
}

export type NoteDailyRow = {
  date: string;
  key: string;
  trackedMinutes: number;
  manualMinutes: number;
  description: string;
  activity?: Pick<Activity, "start" | "end">;
};

function minutesLabel(minutes: number): string {
  const sign = minutes < 0 ? "-" : "";
  const abs = Math.abs(minutes);
  return `${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
}

function dateLabel(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(parsed);
}

export function generateMonthlyNotes(daily: NoteDailyRow[]): Map<string, string> {
  const lines = new Map<string, string[]>();
  for (const row of daily) {
    const description = row.description.trim();
    if (row.trackedMinutes === 0 && row.manualMinutes === 0 && !description) continue;
    const window = row.activity?.start && row.activity?.end ? `${row.activity.start}–${row.activity.end}` : "";
    const line = [dateLabel(row.date), minutesLabel(row.trackedMinutes), window, description]
      .filter((part) => part !== "")
      .join(" · ");
    const bucket = lines.get(row.key) ?? lines.set(row.key, []).get(row.key)!;
    bucket.push(line);
  }
  return new Map([...lines.entries()].map(([key, value]) => [key, value.join("\n")]));
}
