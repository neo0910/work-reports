import type { ReportRow } from "../../../shared/api/types";

type ManualRow = Pick<ReportRow, "dailyManualMinutes" | "monthManualMinutes">;

export function initialMonthManualInput(row?: ManualRow | null): string {
  return String(row?.monthManualMinutes ?? 0);
}

export function parseMonthManualInput(input: string): number | null {
  if (input.trim() === "") return null;
  const minutes = Number(input);
  return Number.isInteger(minutes) ? minutes : null;
}

export function monthManualTotal(dailyManualMinutes: number, input: string): number | null {
  const monthMinutes = parseMonthManualInput(input);
  return monthMinutes === null ? null : dailyManualMinutes + monthMinutes;
}
