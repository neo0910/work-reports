import { describe, expect, test } from "bun:test";
import type { AppConfig } from "../../../../shared/api/types.ts";
import { buildConfigWithRules, isDraftDirty, toDraft, validateDateKey, validateOverride } from "./rules.ts";

const config: AppConfig = {
  timezone: "Europe/Berlin",
  overrides: [{ from: "2026-12-01T09:00:00.000Z", to: "2026-12-01T10:00:00.000Z", key: "STY-1" }],
  merge: [{ date: "2026-12-02", key: "STY-2", to: "STY-1" }],
  drop: [{ date: "2026-12-03", key: "STY-3" }],
  extra_field: "keep me",
};

describe("rules", () => {
  test("builds an independent draft and detects changes", () => {
    const draft = toDraft(config);
    expect(draft.overrides).toEqual(config.overrides!);
    expect(isDraftDirty(config, draft)).toBe(false);

    draft.drop.push({ date: "2026-12-04", key: "STY-4" });
    expect(isDraftDirty(config, draft)).toBe(true);
  });

  test("preserves unknown config fields when saving rules", () => {
    const draft = toDraft(config);
    draft.drop = [];
    const next = buildConfigWithRules(config, draft);
    expect(next.extra_field).toBe("keep me");
    expect(next.timezone).toBe("Europe/Berlin");
    expect(next.drop).toEqual([]);
    expect(next.overrides).toEqual(config.overrides!);
  });

  test("validates overrides and date-key rules", () => {
    expect(validateOverride("2026-12-01T09:00:00.000Z", "2026-12-01T10:00:00.000Z", "STY-1")).toBeNull();
    expect(validateOverride("2026-12-01T10:00:00.000Z", "2026-12-01T10:00:00.000Z", "STY-1")).not.toBeNull();
    expect(validateOverride("bad", "2026-12-01T10:00:00.000Z", "STY-1")).not.toBeNull();
    expect(validateOverride("2026-12-01T09:00:00.000Z", "2026-12-01T10:00:00.000Z", " ")).not.toBeNull();

    expect(validateDateKey("2026-12-02", "STY-2", "STY-1")).toBeNull();
    expect(validateDateKey("2026-12-02", "STY-2")).toBeNull();
    expect(validateDateKey("02-12-2026", "STY-2")).not.toBeNull();
    expect(validateDateKey("2026-12-02", "STY-2", "")).not.toBeNull();
  });
});
