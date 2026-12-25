import { describe, expect, test } from "bun:test";
import {
  formatDateLabel,
  formatDateTime,
  formatMinutes,
  formatMonthLabel,
  formatSignedMinutes,
  formatUsd,
} from "./format.ts";

describe("format", () => {
  test("formats minutes as signed H:MM", () => {
    expect(formatMinutes(0)).toBe("0:00");
    expect(formatMinutes(-270)).toBe("-4:30");
    expect(formatMinutes(3767)).toBe("62:47");
  });

  test("formats signed minute adjustments", () => {
    expect(formatSignedMinutes(0)).toBe("0:00");
    expect(formatSignedMinutes(30)).toBe("+0:30");
    expect(formatSignedMinutes(-60)).toBe("-1:00");
  });

  test("formats USD with grouping and cents", () => {
    expect(formatUsd(2385.75)).toBe("$2,385.75");
    expect(formatUsd(0)).toBe("$0.00");
  });

  test("formats month, date and date-time labels", () => {
    expect(formatMonthLabel("2026-12")).toBe("December 2026");
    expect(formatDateLabel("2026-12-19")).toBe("Sat, Dec 19");
    expect(formatDateTime(null)).toBe("");
    expect(formatDateTime("not a date")).toBe("not a date");
  });
});
