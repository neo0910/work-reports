import { useEffect, useState } from "react";
import { errorMessage } from "../../../shared/api/client";
import { useUpdateKeyMeta, useUpdateMonthKey } from "../../../shared/api/mutations";
import type { ReportRow } from "../../../shared/api/types";

export type MonthKeyDialogProps = {
  month: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row?: ReportRow | null;
};

export function useMonthKeyDialog({ month, open, onOpenChange, row }: MonthKeyDialogProps) {
  const isEdit = Boolean(row);
  const updateKeyMeta = useUpdateKeyMeta();
  const updateMonthKey = useUpdateMonthKey();

  const [key, setKey] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [manualMinutes, setManualMinutes] = useState("0");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setKey(row?.key ?? "");
    setTitle(row?.title ?? "");
    setDescription(row?.description ?? "");
    setManualMinutes(String(row?.manualMinutes ?? 0));
    setNotes(row?.notes ?? "");
    setError(null);
  }, [open, row]);

  const handleSubmit = async () => {
    const cleanKey = key.trim();
    if (!cleanKey) {
      setError("Key is required.");
      return;
    }
    const minutes = Number(manualMinutes);
    if (manualMinutes.trim() === "" || !Number.isInteger(minutes)) {
      setError("Manual minutes must be a whole number.");
      return;
    }
    setError(null);
    try {
      await updateKeyMeta.mutateAsync({
        key: cleanKey,
        title: title.trim() || cleanKey,
        description: description.trim(),
      });
      await updateMonthKey.mutateAsync({
        month,
        key: cleanKey,
        notes,
        manualMinutes: minutes,
      });
      onOpenChange(false);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const saving = updateKeyMeta.isPending || updateMonthKey.isPending;

  return {
    isEdit,
    dialogTitle: isEdit && row ? `Edit ${row.key}` : "Add monthly row",
    dialogDescription: isEdit
      ? "Title and description are shared across months; minutes and notes belong to this month."
      : "Create a monthly category or add notes for a new key.",
    key,
    title,
    description,
    manualMinutes,
    notes,
    generatedNotes: row?.generatedNotes ?? "",
    error,
    saving,
    setKey,
    setTitle,
    setDescription,
    setManualMinutes,
    setNotes,
    handleSubmit,
    close: () => onOpenChange(false),
  };
}
