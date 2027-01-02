import { describe, expect, test } from "bun:test";
import {
  billingTotals,
  droppedCellSet,
  generateMonthlyNotes,
  manualMinutesBreakdown,
  shippingCentsFromUsd,
  storedManualMinutesBreakdown,
} from "./report-logic.ts";

describe("billingTotals", () => {
  test("rounds the invoice amount once from total billed minutes, not from rounded rows", () => {
    expect(billingTotals(3767, 38, 0)).toEqual({
      amountUsd: 2385.77,
      shippingUsd: 0,
      totalUsd: 2385.77,
    });
  });

  test("adds shipping to the invoice total", () => {
    expect(billingTotals(3767, 38, shippingCentsFromUsd(10))).toEqual({
      amountUsd: 2385.77,
      shippingUsd: 10,
      totalUsd: 2395.77,
    });
  });

  test("handles zero rate, negative billed minutes and shipping rounding", () => {
    expect(billingTotals(0, 38, 1000)).toEqual({ amountUsd: 0, shippingUsd: 10, totalUsd: 10 });
    expect(billingTotals(-120, 38, 0)).toEqual({ amountUsd: -76, shippingUsd: 0, totalUsd: -76 });
    expect(billingTotals(120, 0, 500)).toEqual({ amountUsd: 0, shippingUsd: 5, totalUsd: 5 });
    expect(shippingCentsFromUsd(12.345)).toBe(1235);
    expect(shippingCentsFromUsd(19.99)).toBe(1999);
  });
});

describe("droppedCellSet", () => {
  test("indexes drop rules by date and key", () => {
    const cells = droppedCellSet([
      { date: "2026-12-03", key: "STY-214" },
      { date: "2026-12-04", key: "STY-214" },
    ]);
    expect(cells.has("2026-12-03|STY-214")).toBe(true);
    expect(cells.has("2026-12-04|STY-214")).toBe(true);
    expect(cells.has("2026-12-03|STY-73")).toBe(false);
    expect(droppedCellSet(undefined).size).toBe(0);
  });
});

describe("manualMinutesBreakdown", () => {
  test("keeps daily and monthly manual minutes separate", () => {
    expect(manualMinutesBreakdown(600, 0)).toEqual({
      dailyManualMinutes: 600,
      monthManualMinutes: 0,
      manualMinutes: 600,
    });
    expect(manualMinutesBreakdown(-210, 0)).toEqual({
      dailyManualMinutes: -210,
      monthManualMinutes: 0,
      manualMinutes: -210,
    });
  });

  test("changes only the monthly component when a monthly adjustment is saved", () => {
    const before = manualMinutesBreakdown(-210, 0);
    const after = manualMinutesBreakdown(before.dailyManualMinutes, 30);
    expect(after).toEqual({
      dailyManualMinutes: -210,
      monthManualMinutes: 30,
      manualMinutes: -180,
    });
  });

  test("normalizes stored rows without split fields", () => {
    expect(storedManualMinutesBreakdown({ manualMinutes: 600 })).toEqual({
      dailyManualMinutes: 0,
      monthManualMinutes: 600,
      manualMinutes: 600,
    });
    expect(storedManualMinutesBreakdown({ manualMinutes: -180, monthManualMinutes: 30 })).toEqual({
      dailyManualMinutes: -210,
      monthManualMinutes: 30,
      manualMinutes: -180,
    });
    expect(storedManualMinutesBreakdown({ manualMinutes: -180, dailyManualMinutes: -210 })).toEqual({
      dailyManualMinutes: -210,
      monthManualMinutes: 30,
      manualMinutes: -180,
    });
  });
});

describe("generateMonthlyNotes", () => {
  const daily = [
    {
      date: "2026-12-06",
      key: "STY-215",
      trackedMinutes: 119,
      manualMinutes: 0,
      description: "Compact menu items: planned and implemented.",
      activity: { start: "17:31", end: "19:57" },
    },
    {
      date: "2026-12-07",
      key: "STY-215",
      trackedMinutes: 31,
      manualMinutes: -15,
      description: "Second day.",
    },
    {
      date: "2026-12-01",
      key: "STY-73",
      trackedMinutes: 0,
      manualMinutes: -60,
      description: "Menu replacement.",
    },
    {
      date: "2026-12-03",
      key: "STY-73",
      trackedMinutes: 0,
      manualMinutes: 0,
      description: "",
    },
    {
      date: "2026-12-04",
      key: "STY-214",
      trackedMinutes: 0,
      manualMinutes: 0,
      description: "Shared components audit.",
    },
  ];

  test("builds one note line per daily row with window and description", () => {
    const notes = generateMonthlyNotes(daily);
    expect(notes.get("STY-215")).toBe(
      "Dec 6 · 1:59 · 17:31–19:57 · Compact menu items: planned and implemented.\nDec 7 · 0:31 · Second day.",
    );
    expect(notes.get("STY-73")).toBe("Dec 1 · 0:00 · Menu replacement.");
    expect(notes.get("STY-214")).toBe("Dec 4 · 0:00 · Shared components audit.");
  });

  test("skips empty zero-minute rows and returns no entries for unrelated keys", () => {
    const notes = generateMonthlyNotes(daily);
    expect(notes.size).toBe(3);
    expect(notes.has("STY-300")).toBe(false);
    expect(generateMonthlyNotes([]).size).toBe(0);
  });
});
