import { z } from "zod";

export const monthSchema = z.string().regex(/^\d{4}-\d{2}$/, "Expected YYYY-MM");

export const eventSchema = z.looseObject({
  t: z.number().int().nonnegative(),
  ev: z.string().min(1),
  sid: z.string().min(1),
  cwd: z.string().nullable().optional(),
  repo: z.string().nullable().optional(),
  branch: z.string().nullable().optional(),
  tool: z.string().optional(),
  file: z.string().optional(),
  cmd: z.string().optional(),
  prompt: z.string().max(200).optional(),
});
export type Event = z.infer<typeof eventSchema>;

export const eventsBatchSchema = z.object({
  events: z.array(eventSchema).min(1).max(5_000),
});

export const overrideSchema = z.object({
  from: z.string(),
  to: z.string(),
  key: z.string(),
  note: z.string().optional(),
});

export const mergeSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  key: z.string(),
  to: z.string(),
});

export const dropSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  key: z.string(),
});

export const timezoneHistorySchema = z.object({
  before: z.string(),
  timezone: z.string().min(1),
});

export const configSchema = z.looseObject({
  language: z.string().optional(),
  timezone: z.string().optional(),
  timezone_history: z.array(timezoneHistorySchema).optional(),
  rate_usd_per_hour: z.number().positive().optional(),
  tracking: z
    .looseObject({
      idle_minutes: z.number().positive().optional(),
      ticket_keys: z.array(z.string()).optional(),
      no_ticket_key: z.string().optional(),
    })
    .optional(),
  overrides: z.array(overrideSchema).optional(),
  merge: z.array(mergeSchema).optional(),
  drop: z.array(dropSchema).optional(),
});
export type Config = z.infer<typeof configSchema>;
