import { useEffect, useState } from "react";
import { errorMessage } from "../../../shared/api/client";
import { useSaveConfig } from "../../../shared/api/mutations";
import { useConfigQuery } from "../../../shared/api/queries";
import {
  buildConfigFromForm,
  EMPTY_SETTINGS_FORM,
  formFromConfig,
  isSettingsDirty,
  type SettingsForm,
  type TimezoneHistoryFormEntry,
} from "./utils/settings";

export function useSettingsPage() {
  const { data: config, isLoading, error } = useConfigQuery();
  const saveConfig = useSaveConfig();

  const [form, setForm] = useState<SettingsForm>(EMPTY_SETTINGS_FORM);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  useEffect(() => {
    if (!config) return;
    setForm(formFromConfig(config));
  }, [config]);

  const dirty = config ? isSettingsDirty(config, form) : false;

  const updateField = <K extends keyof SettingsForm>(field: K, value: SettingsForm[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const updateHistoryEntry = (index: number, patch: Partial<TimezoneHistoryFormEntry>) => {
    setForm((prev) => ({
      ...prev,
      timezoneHistory: prev.timezoneHistory.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)),
    }));
  };

  const addHistoryEntry = () => {
    setForm((prev) => ({ ...prev, timezoneHistory: [...prev.timezoneHistory, { before: "", timezone: "" }] }));
  };

  const removeHistoryEntry = (index: number) => {
    setForm((prev) => ({
      ...prev,
      timezoneHistory: prev.timezoneHistory.filter((_, i) => i !== index),
    }));
  };

  const discard = () => {
    if (!config) return;
    setForm(formFromConfig(config));
    setMessage(null);
  };

  const save = async () => {
    if (!config) return;
    setMessage(null);
    const built = buildConfigFromForm(config, form);
    if (built.error) {
      setMessage({ tone: "danger", text: built.error });
      return;
    }
    try {
      await saveConfig.mutateAsync(built.config);
      setMessage({ tone: "success", text: "Settings saved." });
    } catch (err) {
      setMessage({ tone: "danger", text: errorMessage(err) });
    }
  };

  return {
    config,
    isLoading,
    error,
    form,
    dirty,
    message,
    saving: saveConfig.isPending,
    updateField,
    updateHistoryEntry,
    addHistoryEntry,
    removeHistoryEntry,
    discard,
    save,
  };
}
