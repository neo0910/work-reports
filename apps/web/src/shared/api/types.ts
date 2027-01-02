export type Activity = {
  start: string;
  end: string;
  sessions: number;
  edits: number;
  reads: number;
  edited: { file: string; count: number }[];
  areas: { name: string; edits: number }[];
  commands: string[];
  prompts: string[];
  tools: Record<string, number>;
};

export type ReportRow = {
  key: string;
  title: string;
  description: string;
  trackedMinutes: number;
  dailyManualMinutes: number;
  monthManualMinutes: number;
  manualMinutes: number;
  billedMinutes: number;
  hours: string;
  amountUsd: number;
  notes: string;
  generatedNotes: string;
};

export type ReportDaily = {
  date: string;
  key: string;
  trackedMinutes: number;
  manualMinutes: number;
  billedMinutes: number;
  amountUsd: number;
  description: string;
  repos: string[];
  branches: string[];
  activity?: Activity;
};

export type MonthReport = {
  month: string;
  status: "open" | "locked" | "invoiced";
  invoiceNumber: string | null;
  lockedAt: string | null;
  rateUsdPerHour: number;
  totals: {
    trackedMinutes: number;
    manualMinutes: number;
    billedMinutes: number;
    amountUsd: number;
    shippingUsd: number;
    totalUsd: number;
  };
  rows: ReportRow[];
  daily: ReportDaily[];
};

export type MonthSummary = {
  month: string;
  status: string;
};

export type MonthList = {
  months: MonthSummary[];
};

export type OverrideRule = {
  from: string;
  to: string;
  key: string;
  note?: string;
};

export type MergeRule = {
  date: string;
  key: string;
  to: string;
};

export type DropRule = {
  date: string;
  key: string;
};

export type TimezoneHistoryEntry = {
  before: string;
  timezone: string;
};

export type TrackingConfig = {
  idle_minutes?: number;
  ticket_keys?: string[];
  no_ticket_key?: string;
};

export type AppConfig = {
  language?: string;
  timezone?: string;
  timezone_history?: TimezoneHistoryEntry[];
  rate_usd_per_hour?: number;
  tracking?: TrackingConfig;
  overrides?: OverrideRule[];
  merge?: MergeRule[];
  drop?: DropRule[];
  [key: string]: unknown;
};
