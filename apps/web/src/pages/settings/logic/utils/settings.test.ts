import { describe, expect, test } from "bun:test";
import type { AppConfig } from "../../../../shared/api/types.ts";
import { buildConfigFromForm, formFromConfig, isSettingsDirty } from "./settings.ts";

const config: AppConfig = {
  timezone: "Europe/Berlin",
  timezone_history: [{ before: "2026-12-19T14:03:37.100Z", timezone: "Europe/Minsk" }],
  rate_usd_per_hour: 38,
  tracking: { idle_minutes: 20, ticket_keys: ["STY"], no_ticket_key: "no-ticket" },
  overrides: [{ from: "2026-12-01T09:00:00.000Z", to: "2026-12-01T10:00:00.000Z", key: "STY-1" }],
  custom: "keep",
};

describe("settings", () => {
  test("round-trips a config through the form and preserves unknown fields", () => {
    const form = formFromConfig(config);
    expect(isSettingsDirty(config, form)).toBe(false);
    const built = buildConfigFromForm(config, form);
    expect(built.error).toBeNull();
    expect(built.config.custom).toBe("keep");
    expect(built.config.overrides).toEqual(config.overrides!);
    expect(built.config.rate_usd_per_hour).toBe(38);
    expect(built.config.timezone).toBe("Europe/Berlin");
    expect(built.config.timezone_history?.[0]?.timezone).toBe("Europe/Minsk");
    expect(built.config.tracking?.idle_minutes).toBe(20);
    expect(built.config.tracking?.ticket_keys).toEqual(["STY"]);
  });

  test("parses comma-separated ticket keys and trims values", () => {
    const form = { ...formFromConfig(config), ticketKeys: " sty, abc ,", rateUsd: "42.5" };
    const built = buildConfigFromForm(config, form);
    expect(built.error).toBeNull();
    expect(built.config.rate_usd_per_hour).toBe(42.5);
    expect(built.config.tracking?.ticket_keys).toEqual(["STY", "ABC"]);
  });

  test("rejects invalid rate, timezone and idle minutes", () => {
    const base = formFromConfig(config);
    expect(buildConfigFromForm(config, { ...base, rateUsd: "0" }).error).not.toBeNull();
    expect(buildConfigFromForm(config, { ...base, rateUsd: "abc" }).error).not.toBeNull();
    expect(buildConfigFromForm(config, { ...base, timezone: "Mars/Olympus" }).error).not.toBeNull();
    expect(buildConfigFromForm(config, { ...base, idleMinutes: "-5" }).error).not.toBeNull();
    expect(
      buildConfigFromForm(config, { ...base, timezoneHistory: [{ before: "", timezone: "Europe/Berlin" }] }).error,
    ).not.toBeNull();
  });

  test("clears optional values", () => {
    const form = { ...formFromConfig(config), rateUsd: "", idleMinutes: "", ticketKeys: "", noTicketKey: "" };
    const built = buildConfigFromForm(config, form);
    expect(built.error).toBeNull();
    expect(built.config.rate_usd_per_hour).toBeUndefined();
    expect(built.config.tracking?.idle_minutes).toBeUndefined();
    expect(built.config.tracking?.ticket_keys).toEqual([]);
    expect(built.config.tracking?.no_ticket_key).toBeUndefined();
  });
});
