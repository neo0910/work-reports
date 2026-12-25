import { bigint, bigserial, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

export const events = pgTable(
  "events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    hash: text("hash").notNull().unique(),
    t: bigint("t", { mode: "number" }).notNull(),
    ev: text("ev").notNull(),
    sid: text("sid").notNull(),
    cwd: text("cwd"),
    repo: text("repo"),
    branch: text("branch"),
    tool: text("tool"),
    file: text("file"),
    cmd: text("cmd"),
    prompt: text("prompt"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("events_t_idx").on(t.t)],
);

export const config = pgTable("config", {
  id: integer("id").primaryKey().default(1),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const keyMeta = pgTable("key_meta", {
  key: text("key").primaryKey(),
  title: text("title").notNull().default(""),
  description: text("description").notNull().default(""),
  source: text("source").notNull().default("manual"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Manual cells of the Daily sheet: extra minutes and a per-day description for a key. */
export const dailyEntries = pgTable(
  "daily_entries",
  {
    date: date("date", { mode: "string" }).notNull(),
    key: text("key").notNull(),
    manualMinutes: integer("manual_minutes").notNull().default(0),
    description: text("description").notNull().default(""),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.date, t.key] })],
);

/** Per-month key fields of the monthly sheet (Notes and month-level manual categories). */
export const monthKeys = pgTable(
  "month_keys",
  {
    month: text("month").notNull(),
    key: text("key").notNull(),
    notes: text("notes").notNull().default(""),
    manualMinutes: integer("manual_minutes").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.month, t.key] })],
);

export const months = pgTable("months", {
  month: text("month").primaryKey(),
  status: text("status").notNull().default("open"),
  invoiceNumber: text("invoice_number"),
  shippingCents: integer("shipping_cents").notNull().default(0),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  snapshot: jsonb("snapshot").$type<unknown>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
