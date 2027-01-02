import { useState } from "react";
import { createColumnHelper } from "@tanstack/react-table";
import { errorMessage } from "../../../shared/api/client";
import { useLockMonth, useUnlockMonth } from "../../../shared/api/mutations";
import { useMonthReportQuery } from "../../../shared/api/queries";
import type { Activity, ReportDaily, ReportRow } from "../../../shared/api/types";
import {
  formatDateLabel,
  formatDateTime,
  formatMinutes,
  formatMonthLabel,
  formatSignedMinutes,
  formatUsd,
} from "../../../shared/lib/format";
import type { BadgeTone } from "../../../shared/ui/Badge";
import { Button } from "../../../shared/ui/Button";
import { DataTable, type DataTableFeatures } from "../../../shared/ui/DataTable";
import styles from "../ui/MonthPage.module.css";

const keyHelper = createColumnHelper<DataTableFeatures, ReportRow>();
const dailyHelper = createColumnHelper<DataTableFeatures, ReportDaily>();

type KeyDialogState = { open: boolean; row: ReportRow | null };
type DailyDialogState = { open: boolean; row: ReportDaily | null };
type ActivityState = { open: boolean; label: string; activity: Activity | null };

export function useMonthPage(month: string) {
  const { data, isLoading, error } = useMonthReportQuery(month);
  const lockMonth = useLockMonth();
  const unlockMonth = useUnlockMonth();

  const [keyDialog, setKeyDialog] = useState<KeyDialogState>({ open: false, row: null });
  const [dailyDialog, setDailyDialog] = useState<DailyDialogState>({ open: false, row: null });
  const [activityDialog, setActivityDialog] = useState<ActivityState>({ open: false, label: "", activity: null });
  const [lockDialogOpen, setLockDialogOpen] = useState(false);
  const [unlockDialogOpen, setUnlockDialogOpen] = useState(false);
  const [shippingDialogOpen, setShippingDialogOpen] = useState(false);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const isLocked = Boolean(data && data.status !== "open");
  const statusLabel = data ? data.status.charAt(0).toUpperCase() + data.status.slice(1) : "";
  const statusTone: BadgeTone = data?.status === "open" ? "success" : data?.status === "invoiced" ? "neutral" : "accent";

  const openLockDialog = () => {
    setInvoiceNumber(data?.invoiceNumber ?? "");
    setActionError(null);
    setLockDialogOpen(true);
  };

  const openUnlockDialog = () => {
    setActionError(null);
    setUnlockDialogOpen(true);
  };

  const confirmLock = async () => {
    setActionError(null);
    try {
      await lockMonth.mutateAsync({ month, invoiceNumber: invoiceNumber.trim() || undefined });
      setLockDialogOpen(false);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const confirmUnlock = async () => {
    setActionError(null);
    try {
      await unlockMonth.mutateAsync({ month });
      setUnlockDialogOpen(false);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const keyColumns = keyHelper.columns([
    keyHelper.accessor("key", {
      header: "Key",
      meta: { align: "left" },
      cell: (info) => {
        const row = info.row.original;
        return (
          <div className={styles.keyCell}>
            <span className={styles.keyCode}>{row.key}</span>
            {row.title && row.title !== row.key && <span className={styles.keyTitle}>{row.title}</span>}
          </div>
        );
      },
    }),
    keyHelper.accessor("description", {
      header: "Description",
      meta: { align: "left", mobile: "stack" },
      cell: (info) => <span className={styles.clamp}>{info.getValue() || "—"}</span>,
    }),
    keyHelper.accessor("trackedMinutes", {
      header: "Tracked",
      meta: { align: "right" },
      cell: (info) => formatMinutes(info.getValue()),
    }),
    keyHelper.accessor("manualMinutes", {
      header: "Manual",
      meta: { align: "right" },
      cell: (info) => {
        const row = info.row.original;
        const value = info.getValue();
        const breakdown = `Daily ${formatSignedMinutes(row.dailyManualMinutes)} · Monthly ${formatSignedMinutes(row.monthManualMinutes)}`;
        return (
          <span className={value < 0 ? styles.negative : undefined} title={breakdown}>
            {formatSignedMinutes(value)}
          </span>
        );
      },
    }),
    keyHelper.accessor("billedMinutes", {
      header: "Billed",
      meta: { align: "right" },
      cell: (info) => {
        const value = info.getValue();
        return <span className={value < 0 ? styles.negative : undefined}>{formatMinutes(value)}</span>;
      },
    }),
    keyHelper.accessor("amountUsd", {
      header: "Amount",
      meta: { align: "right" },
      cell: (info) => {
        const value = info.getValue();
        return <span className={value < 0 ? styles.negative : undefined}>{formatUsd(value)}</span>;
      },
    }),
    keyHelper.accessor("notes", {
      header: "Notes",
      meta: { align: "left", mobile: "stack" },
      cell: (info) => {
        const row = info.row.original;
        const text = row.notes || row.generatedNotes || "";
        return (
          <span className={styles.notes} title={text || undefined}>
            {text || "—"}
          </span>
        );
      },
    }),
    keyHelper.display({
      id: "actions",
      header: "",
      enableSorting: false,
      meta: { align: "right" },
      cell: (info) => {
        if (isLocked) return null;
        const row = info.row.original;
        return (
          <Button size="sm" variant="secondary" onClick={() => setKeyDialog({ open: true, row })}>
            Edit
          </Button>
        );
      },
    }),
  ]);

  const dailyColumns = dailyHelper.columns([
    dailyHelper.accessor("date", {
      header: "Date",
      meta: { align: "left" },
      cell: (info) => (
        <div className={styles.dateCell}>
          <span>{formatDateLabel(info.getValue())}</span>
          <span className={styles.dateCode}>{info.getValue()}</span>
        </div>
      ),
    }),
    dailyHelper.accessor("key", {
      header: "Key",
      meta: { align: "left" },
      cell: (info) => <span className={styles.keyCode}>{info.getValue()}</span>,
    }),
    dailyHelper.accessor("description", {
      header: "Description",
      meta: { align: "left", mobile: "stack" },
      cell: (info) => {
        const row = info.row.original;
        const refs = [...row.repos, ...row.branches].slice(0, 3);
        return (
          <div className={styles.descriptionCell}>
            <span className={styles.clamp}>{row.description || "—"}</span>
            {refs.length > 0 && <span className={styles.meta}>{refs.join(" · ")}</span>}
          </div>
        );
      },
    }),
    dailyHelper.accessor("trackedMinutes", {
      header: "Tracked",
      meta: { align: "right" },
      cell: (info) => formatMinutes(info.getValue()),
    }),
    dailyHelper.accessor("manualMinutes", {
      header: "Manual",
      meta: { align: "right" },
      cell: (info) => {
        const value = info.getValue();
        return <span className={value < 0 ? styles.negative : value > 0 ? styles.positive : styles.muted}>
          {formatSignedMinutes(value)}
        </span>;
      },
    }),
    dailyHelper.accessor("billedMinutes", {
      header: "Billed",
      meta: { align: "right" },
      cell: (info) => {
        const value = info.getValue();
        return <span className={value < 0 ? styles.negative : undefined}>{formatMinutes(value)}</span>;
      },
    }),
    dailyHelper.accessor("amountUsd", {
      header: "Amount",
      meta: { align: "right" },
      cell: (info) => {
        const value = info.getValue();
        return <span className={value < 0 ? styles.negative : undefined}>{formatUsd(value)}</span>;
      },
    }),
    dailyHelper.display({
      id: "activity",
      header: "Activity",
      enableSorting: false,
      meta: { align: "left" },
      cell: (info) => {
        const activity = info.row.original.activity;
        if (!activity) return <span className={styles.muted}>—</span>;
        return (
          <div className={styles.activityCell}>
            <span>
              {activity.start}–{activity.end}
            </span>
            <span className={styles.meta}>
              {activity.edits} edits · {activity.sessions} sessions
            </span>
          </div>
        );
      },
    }),
    dailyHelper.display({
      id: "actions",
      header: "",
      enableSorting: false,
      meta: { align: "right" },
      cell: (info) => {
        const row = info.row.original;
        return (
          <div className={styles.actions}>
            {row.activity && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setActivityDialog({
                    open: true,
                    label: `${formatDateLabel(row.date)} · ${row.key}`,
                    activity: row.activity ?? null,
                  })
                }
              >
                Details
              </Button>
            )}
            {!isLocked && (
              <Button size="sm" variant="secondary" onClick={() => setDailyDialog({ open: true, row })}>
                Edit
              </Button>
            )}
          </div>
        );
      },
    }),
  ]);

  return {
    report: data,
    isLoading,
    error,
    isLocked,
    statusLabel,
    statusTone,
    monthLabel: formatMonthLabel(month),
    lockedAtLabel: formatDateTime(data?.lockedAt),
    keyColumns,
    dailyColumns,
    keyDialog: {
      open: keyDialog.open,
      row: keyDialog.row,
      onOpenChange: (open: boolean) => setKeyDialog((prev) => ({ ...prev, open })),
    },
    openAddKey: () => setKeyDialog({ open: true, row: null }),
    dailyDialog: {
      open: dailyDialog.open,
      row: dailyDialog.row,
      onOpenChange: (open: boolean) => setDailyDialog((prev) => ({ ...prev, open })),
    },
    openAddDaily: () => setDailyDialog({ open: true, row: null }),
    activityDialog: {
      ...activityDialog,
      onOpenChange: (open: boolean) => setActivityDialog((prev) => ({ ...prev, open })),
    },
    lock: {
      isOpen: lockDialogOpen,
      invoiceNumber,
      error: actionError,
      saving: lockMonth.isPending,
      setOpen: (open: boolean) => setLockDialogOpen(open),
      setInvoiceNumber,
      openDialog: openLockDialog,
      confirm: confirmLock,
    },
    unlock: {
      isOpen: unlockDialogOpen,
      error: actionError,
      saving: unlockMonth.isPending,
      setOpen: (open: boolean) => setUnlockDialogOpen(open),
      openDialog: openUnlockDialog,
      confirm: confirmUnlock,
    },
    shippingDialog: {
      open: shippingDialogOpen,
      onOpenChange: setShippingDialogOpen,
    },
    openShipping: () => setShippingDialogOpen(true),
    formatSignedMinutes,
  };
}
