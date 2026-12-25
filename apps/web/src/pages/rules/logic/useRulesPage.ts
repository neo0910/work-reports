import { useEffect, useState } from "react";
import { errorMessage } from "../../../shared/api/client";
import { useSaveConfig } from "../../../shared/api/mutations";
import { useConfigQuery } from "../../../shared/api/queries";
import { fromDateTimeLocal } from "../../../shared/lib/datetime";
import { buildConfigWithRules, isDraftDirty, toDraft, validateDateKey, validateOverride, type RulesDraft } from "./utils/rules";

const EMPTY_DRAFT: RulesDraft = { overrides: [], merge: [], drop: [] };

export function useRulesPage() {
  const { data: config, isLoading, error } = useConfigQuery();
  const saveConfig = useSaveConfig();

  const [draft, setDraft] = useState<RulesDraft>(EMPTY_DRAFT);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  const [overrideForm, setOverrideForm] = useState({ from: "", to: "", key: "", note: "" });
  const [mergeForm, setMergeForm] = useState({ date: "", key: "", to: "" });
  const [dropForm, setDropForm] = useState({ date: "", key: "" });

  useEffect(() => {
    if (!config) return;
    setDraft(toDraft(config));
  }, [config]);

  const dirty = config ? isDraftDirty(config, draft) : false;

  const addOverride = () => {
    const from = fromDateTimeLocal(overrideForm.from);
    const to = fromDateTimeLocal(overrideForm.to);
    const errorText = validateOverride(from ?? "", to ?? "", overrideForm.key);
    if (errorText) {
      setMessage({ tone: "danger", text: errorText });
      return;
    }
    const note = overrideForm.note.trim();
    setDraft((prev) => ({
      ...prev,
      overrides: [...prev.overrides, { from: from!, to: to!, key: overrideForm.key.trim(), ...(note ? { note } : {}) }],
    }));
    setOverrideForm({ from: "", to: "", key: "", note: "" });
    setMessage(null);
  };

  const addMerge = () => {
    const errorText = validateDateKey(mergeForm.date, mergeForm.key, mergeForm.to);
    if (errorText) {
      setMessage({ tone: "danger", text: errorText });
      return;
    }
    setDraft((prev) => ({
      ...prev,
      merge: [...prev.merge, { date: mergeForm.date, key: mergeForm.key.trim(), to: mergeForm.to.trim() }],
    }));
    setMergeForm({ date: "", key: "", to: "" });
    setMessage(null);
  };

  const addDrop = () => {
    const errorText = validateDateKey(dropForm.date, dropForm.key);
    if (errorText) {
      setMessage({ tone: "danger", text: errorText });
      return;
    }
    setDraft((prev) => ({
      ...prev,
      drop: [...prev.drop, { date: dropForm.date, key: dropForm.key.trim() }],
    }));
    setDropForm({ date: "", key: "" });
    setMessage(null);
  };

  const removeOverride = (index: number) =>
    setDraft((prev) => ({ ...prev, overrides: prev.overrides.filter((_, i) => i !== index) }));
  const removeMerge = (index: number) =>
    setDraft((prev) => ({ ...prev, merge: prev.merge.filter((_, i) => i !== index) }));
  const removeDrop = (index: number) =>
    setDraft((prev) => ({ ...prev, drop: prev.drop.filter((_, i) => i !== index) }));

  const discard = () => {
    if (!config) return;
    setDraft(toDraft(config));
    setMessage(null);
  };

  const save = async () => {
    if (!config) return;
    setMessage(null);
    try {
      await saveConfig.mutateAsync(buildConfigWithRules(config, draft));
      setMessage({ tone: "success", text: "Rules saved. Reports will be recalculated." });
    } catch (err) {
      setMessage({ tone: "danger", text: errorMessage(err) });
    }
  };

  return {
    config,
    isLoading,
    error,
    draft,
    dirty,
    message,
    saving: saveConfig.isPending,
    overrideForm,
    mergeForm,
    dropForm,
    setOverrideForm,
    setMergeForm,
    setDropForm,
    addOverride,
    addMerge,
    addDrop,
    removeOverride,
    removeMerge,
    removeDrop,
    discard,
    save,
  };
}
