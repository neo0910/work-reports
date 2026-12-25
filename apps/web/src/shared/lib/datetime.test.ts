import { describe, expect, test } from "bun:test";
import { fromDateTimeLocal, toDateTimeLocal } from "./datetime.ts";

describe("datetime", () => {
  test("round-trips a local date-time through ISO", () => {
    const local = "2026-12-19T15:03";
    const iso = fromDateTimeLocal(local);
    expect(iso).not.toBeNull();
    expect(toDateTimeLocal(iso!)).toBe(local);
  });

  test("returns null or empty string for invalid input", () => {
    expect(fromDateTimeLocal("")).toBeNull();
    expect(fromDateTimeLocal("nope")).toBeNull();
    expect(toDateTimeLocal("")).toBe("");
    expect(toDateTimeLocal("nope")).toBe("");
  });
});
