import type { AppConfig, TimezoneHistoryEntry, TrackingConfig } from "../../../../shared/api/types";
import { fromDateTimeLocal, toDateTimeLocal } from "../../../../shared/lib/datetime";

export type TimezoneHistoryFormEntry = {
  before: string;
  timezone: string;
};

export type SettingsForm = {
  rateUsd: string;
  timezone: string;
  timezoneHistory: TimezoneHistoryFormEntry[];
  idleMinutes: string;
  ticketKeys: string;
  noTicketKey: string;
};

export const EMPTY_SETTINGS_FORM: SettingsForm = {
  rateUsd: "",
  timezone: "",
  timezoneHistory: [],
  idleMinutes: "",
  ticketKeys: "",
  noTicketKey: "",
};

export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function formFromConfig(config: AppConfig): SettingsForm {
  const tracking = config.tracking ?? {};
  return {
    rateUsd: config.rate_usd_per_hour != null ? String(config.rate_usd_per_hour) : "",
    timezone: config.timezone ?? "",
    timezoneHistory: (config.timezone_history ?? []).map((entry) => ({
      before: toDateTimeLocal(entry.before),
      timezone: entry.timezone,
    })),
    idleMinutes: tracking.idle_minutes != null ? String(tracking.idle_minutes) : "",
    ticketKeys: (tracking.ticket_keys ?? []).join(", "),
    noTicketKey: tracking.no_ticket_key ?? "",
  };
}

function isDirty(config: AppConfig, form: SettingsForm): boolean {
  return JSON.stringify(formFromConfig(config)) !== JSON.stringify(form);
}

export function isSettingsDirty(config: AppConfig, form: SettingsForm): boolean {
  return isDirty(config, form);
}

export function buildConfigFromForm(config: AppConfig, form: SettingsForm): { config: AppConfig; error: string | null } {
  let rate: number | undefined;
  if (form.rateUsd.trim() !== "") {
    rate = Number(form.rateUsd);
    if (!Number.isFinite(rate) || rate <= 0) {
      return { config, error: "Hourly rate must be a positive number." };
    }
  }

  const timezone = form.timezone.trim();
  if (!isValidTimeZone(timezone)) {
    return { config, error: "Base timezone must be a valid IANA timezone, for example Europe/Berlin." };
  }

  const history: TimezoneHistoryEntry[] = [];
  for (const entry of form.timezoneHistory) {
    const before = fromDateTimeLocal(entry.before);
    if (!before) {
      return { config, error: "Each timezone history entry needs a valid switch instant." };
    }
    if (!isValidTimeZone(entry.timezone)) {
      return { config, error: `Invalid timezone in history: ${entry.timezone || "(empty)"}.` };
    }
    history.push({ before, timezone: entry.timezone.trim() });
  }

  let idleMinutes: number | undefined;
  if (form.idleMinutes.trim() !== "") {
    idleMinutes = Number(form.idleMinutes);
    if (!Number.isFinite(idleMinutes) || idleMinutes <= 0) {
      return { config, error: "Idle minutes must be a positive number." };
    }
  }

  const tracking: TrackingConfig = {
    ...(config.tracking ?? {}),
    idle_minutes: idleMinutes,
    ticket_keys: form.ticketKeys
      .split(",")
      .map((key) => key.trim().toUpperCase())
      .filter(Boolean),
    no_ticket_key: form.noTicketKey.trim() || undefined,
  };

  return {
    config: {
      ...config,
      rate_usd_per_hour: rate,
      timezone,
      timezone_history: history,
      tracking,
    },
    error: null,
  };
}
