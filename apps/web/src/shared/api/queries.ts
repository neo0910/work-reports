import { queryOptions, useQuery } from "@tanstack/react-query";
import { apiError, type ApiClient } from "./client";
import { useApi } from "./ConnectionProvider";
import type { AppConfig, MonthList, MonthReport } from "./types";

export const queryKeys = {
  months: ["months"] as const,
  report: (month: string) => ["month", month] as const,
  config: ["config"] as const,
};

export const monthsQueryOptions = (client: ApiClient) =>
  queryOptions({
    queryKey: queryKeys.months,
    queryFn: async (): Promise<MonthList> => {
      const res = await client.api.months.$get();
      if (!res.ok) throw apiError(res.status, "Loading months");
      return (await res.json()) as MonthList;
    },
    staleTime: 60_000,
  });

export const monthReportQueryOptions = (client: ApiClient, month: string) =>
  queryOptions({
    queryKey: queryKeys.report(month),
    queryFn: async (): Promise<MonthReport> => {
      const res = await client.api.months[":month"].report.$get({ param: { month } });
      if (!res.ok) throw apiError(res.status, `Loading report for ${month}`);
      return (await res.json()) as MonthReport;
    },
    staleTime: 30_000,
  });

export const configQueryOptions = (client: ApiClient) =>
  queryOptions({
    queryKey: queryKeys.config,
    queryFn: async (): Promise<AppConfig> => {
      const res = await client.api.config.$get();
      if (!res.ok) throw apiError(res.status, "Loading config");
      return (await res.json()) as AppConfig;
    },
    staleTime: 30_000,
  });

export function useMonthsQuery() {
  return useQuery(monthsQueryOptions(useApi()));
}

export function useMonthReportQuery(month: string) {
  return useQuery(monthReportQueryOptions(useApi(), month));
}

export function useConfigQuery() {
  return useQuery(configQueryOptions(useApi()));
}
