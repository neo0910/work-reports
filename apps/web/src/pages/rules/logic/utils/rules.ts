import type { AppConfig, DropRule, MergeRule, OverrideRule } from "../../../../shared/api/types";

export type RulesDraft = {
  overrides: OverrideRule[];
  merge: MergeRule[];
  drop: DropRule[];
};

export function toDraft(config: AppConfig): RulesDraft {
  return {
    overrides: (config.overrides ?? []).map((rule) => ({ ...rule })),
    merge: (config.merge ?? []).map((rule) => ({ ...rule })),
    drop: (config.drop ?? []).map((rule) => ({ ...rule })),
  };
}

export function isDraftDirty(config: AppConfig, draft: RulesDraft): boolean {
  return JSON.stringify(toDraft(config)) !== JSON.stringify(draft);
}

export function buildConfigWithRules(config: AppConfig, draft: RulesDraft): AppConfig {
  return {
    ...config,
    overrides: draft.overrides,
    merge: draft.merge,
    drop: draft.drop,
  };
}

export function validateOverride(from: string, to: string, key: string): string | null {
  if (!from || !to) return "Both start and end are required.";
  if (key.trim() === "") return "Key is required.";
  const fromMs = Date.parse(from);
  const toMs = Date.parse(to);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return "Start and end must be valid dates.";
  if (fromMs >= toMs) return "Start must be before end.";
  return null;
}

export function validateDateKey(date: string, key: string, to?: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Date must use YYYY-MM-DD.";
  if (key.trim() === "") return "Key is required.";
  if (to !== undefined && to.trim() === "") return "Target key is required.";
  return null;
}
