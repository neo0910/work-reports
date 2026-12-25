import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiError } from "./client";
import { useApi } from "./ConnectionProvider";
import { queryKeys } from "./queries";
import type { AppConfig } from "./types";

export type DailyEntryInput = {
  date: string;
  key: string;
  manualMinutes?: number;
  description?: string;
};

export type MonthKeyInput = {
  month: string;
  key: string;
  notes?: string;
  manualMinutes?: number;
};

export type KeyMetaInput = {
  key: string;
  title?: string;
  description?: string;
};

export type ShippingInput = {
  month: string;
  shippingUsd: number;
};

export function useUpdateDailyEntry() {
  const client = useApi();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (params: DailyEntryInput) => {
      const res = await client.api.days[":date"].entries[":key"].$put({
        param: { date: params.date, key: params.key },
        json: { manualMinutes: params.manualMinutes, description: params.description },
      });
      if (!res.ok) throw apiError(res.status, "Saving daily entry");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["month"] });
      qc.invalidateQueries({ queryKey: queryKeys.months });
    },
  });
}

export function useUpdateMonthKey() {
  const client = useApi();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (params: MonthKeyInput) => {
      const res = await client.api.months[":month"].keys[":key"].$put({
        param: { month: params.month, key: params.key },
        json: { notes: params.notes, manualMinutes: params.manualMinutes },
      });
      if (!res.ok) throw apiError(res.status, "Saving month key");
      return res.json();
    },
    onSuccess: (_data, params) => {
      qc.invalidateQueries({ queryKey: queryKeys.report(params.month) });
      qc.invalidateQueries({ queryKey: queryKeys.months });
    },
  });
}

export function useUpdateKeyMeta() {
  const client = useApi();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (params: KeyMetaInput) => {
      const res = await client.api["key-meta"][":key"].$put({
        param: { key: params.key },
        json: { title: params.title, description: params.description },
      });
      if (!res.ok) throw apiError(res.status, "Saving key info");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["month"] });
    },
  });
}

export function useUpdateShipping() {
  const client = useApi();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (params: ShippingInput) => {
      const res = await client.api.months[":month"].shipping.$put({
        param: { month: params.month },
        json: { shippingUsd: params.shippingUsd },
      });
      if (!res.ok) throw apiError(res.status, "Saving shipping");
      return res.json();
    },
    onSuccess: (_data, params) => {
      qc.invalidateQueries({ queryKey: queryKeys.report(params.month) });
      qc.invalidateQueries({ queryKey: queryKeys.months });
    },
  });
}

export function useLockMonth() {
  const client = useApi();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (params: { month: string; invoiceNumber?: string }) => {
      const res = await client.api.months[":month"].lock.$post({
        param: { month: params.month },
        json: params.invoiceNumber ? { invoiceNumber: params.invoiceNumber } : {},
      });
      if (!res.ok) throw apiError(res.status, "Locking month");
      return res.json();
    },
    onSuccess: (_data, params) => {
      qc.invalidateQueries({ queryKey: queryKeys.report(params.month) });
      qc.invalidateQueries({ queryKey: queryKeys.months });
    },
  });
}

export function useUnlockMonth() {
  const client = useApi();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (params: { month: string }) => {
      const res = await client.api.months[":month"].unlock.$post({ param: { month: params.month } });
      if (!res.ok) throw apiError(res.status, "Unlocking month");
      return res.json();
    },
    onSuccess: (_data, params) => {
      qc.invalidateQueries({ queryKey: queryKeys.report(params.month) });
      qc.invalidateQueries({ queryKey: queryKeys.months });
    },
  });
}

export function useSaveConfig() {
  const client = useApi();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (config: AppConfig) => {
      const res = await client.api.config.$put({ json: config });
      if (!res.ok) throw apiError(res.status, "Saving config");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.config });
      qc.invalidateQueries({ queryKey: ["month"] });
      qc.invalidateQueries({ queryKey: queryKeys.months });
    },
  });
}
