import { useEffect, useState } from "react";
import { errorMessage } from "../../../shared/api/client";
import { useUpdateDailyEntry } from "../../../shared/api/mutations";
import type { ReportDaily } from "../../../shared/api/types";

export type DailyEntryDialogProps = {
  month: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row?: ReportDaily | null;
};

export function useDailyEntryDialog({ month, open, onOpenChange, row }: DailyEntryDialogProps) {
  const isEdit = Boolean(row);
  const updateDaily = useUpdateDailyEntry();

  const [date, setDate] = useState(`${month}-01`);
  const [key, setKey] = useState("");
  const [manualMinutes, setManualMinutes] = useState("0");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDate(row?.date ?? `${month}-01`);
    setKey(row?.key ?? "");
    setManualMinutes(String(row?.manualMinutes ?? 0));
    setDescription(row?.description ?? "");
    setError(null);
  }, [open, row, month]);

  const handleSubmit = async () => {
    const cleanKey = key.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError("Date must use YYYY-MM-DD.");
      return;
    }
    if (!date.startsWith(`${month}-`)) {
      setError(`Date must belong to ${month}.`);
      return;
    }
    if (!cleanKey) {
      setError("Key is required.");
      return;
    }
    const minutes = Number(manualMinutes);
    if (manualMinutes.trim() === "" || !Number.isInteger(minutes)) {
      setError("Manual minutes must be a whole number.");
      return;
    }
    if (minutes < -24 * 60 || minutes > 24 * 60) {
      setError("Manual minutes must be between -1440 and 1440.");
      return;
    }
    setError(null);
    try {
      await updateDaily.mutateAsync({
        date,
        key: cleanKey,
        manualMinutes: minutes,
        description: description.trim(),
      });
      onOpenChange(false);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return {
    isEdit,
    dialogTitle: isEdit && row ? `Edit ${row.date} · ${row.key}` : "Add daily adjustment",
    dialogDescription: isEdit
      ? "Edit the manual adjustment and daily description for this cell."
      : "Add or update manual minutes and a description for any day and key in this month.",
    date,
    key,
    manualMinutes,
    description,
    error,
    saving: updateDaily.isPending,
    setDate,
    setKey,
    setManualMinutes,
    setDescription,
    handleSubmit,
    close: () => onOpenChange(false),
  };
}
