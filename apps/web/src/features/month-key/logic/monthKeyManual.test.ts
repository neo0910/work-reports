import { describe, expect, test } from "bun:test";
import { initialMonthManualInput, monthManualTotal, parseMonthManualInput } from "./monthKeyManual.ts";

describe("monthly manual adjustment", () => {
  test("prefills the monthly component, not the combined manual total", () => {
    expect(initialMonthManualInput({ dailyManualMinutes: 600, monthManualMinutes: 0 })).toBe("0");
    expect(initialMonthManualInput({ dailyManualMinutes: -210, monthManualMinutes: 0 })).toBe("0");
    expect(initialMonthManualInput({ dailyManualMinutes: -210, monthManualMinutes: 30 })).toBe("30");
    expect(initialMonthManualInput(null)).toBe("0");
  });

  test("adds the monthly adjustment to the untouched daily component", () => {
    expect(monthManualTotal(600, "0")).toBe(600);
    expect(monthManualTotal(-210, "0")).toBe(-210);
    expect(monthManualTotal(-210, "30")).toBe(-180);
    expect(monthManualTotal(-210, "-180")).toBe(-390);
  });

  test("rejects empty and fractional adjustments", () => {
    expect(parseMonthManualInput("")).toBeNull();
    expect(parseMonthManualInput("  ")).toBeNull();
    expect(parseMonthManualInput("1.5")).toBeNull();
    expect(parseMonthManualInput("abc")).toBeNull();
    expect(monthManualTotal(-210, "")).toBeNull();
  });
});
