import { Link, useParams } from "@tanstack/react-router";
import { errorMessage } from "../../../shared/api/client";
import { ActivityDialog } from "../../../features/activity-details";
import { DailyEntryDialog } from "../../../features/daily-entry/ui/DailyEntryDialog";
import { InvoiceShippingDialog } from "../../../features/invoice-shipping/ui/InvoiceShippingDialog";
import { MonthKeyDialog } from "../../../features/month-key/ui/MonthKeyDialog";
import { formatMinutes, formatSignedMinutes, formatUsd } from "../../../shared/lib/format";
import { Badge } from "../../../shared/ui/Badge";
import { Button } from "../../../shared/ui/Button";
import { Card } from "../../../shared/ui/Card";
import { DataTable } from "../../../shared/ui/DataTable";
import { Dialog } from "../../../shared/ui/Dialog";
import { Tabs, type TabsItem } from "../../../shared/ui/Tabs";
import { Field } from "../../../shared/ui/Field";
import { Input } from "../../../shared/ui/Input";
import { useMonthPage } from "../logic/useMonthPage";
import styles from "./MonthPage.module.css";

export function MonthPage() {
  const { month } = useParams({ from: "/months/$month" });
  const page = useMonthPage(month);
  const { report, isLoading, error, isLocked, statusLabel, statusTone, monthLabel } = page;

  if (isLoading) {
    return (
      <main className={styles.page}>
        <p className={styles.state}>Loading report…</p>
      </main>
    );
  }

  if (error || !report) {
    return (
      <main className={styles.page}>
        <div className={styles.errorBox}>
          <p>{error ? errorMessage(error) : `Failed to load report for ${month}.`}</p>
          <Link to="/settings" className={styles.link}>
            Open settings
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <Link to="/months" className={styles.backLink}>
        ← All months
      </Link>

      <header className={styles.header}>
        <div className={styles.heading}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{monthLabel}</h1>
            <Badge tone={statusTone}>{statusLabel}</Badge>
          </div>
          <p className={styles.subtitle}>
            {report.rateUsdPerHour ? `$${report.rateUsdPerHour}/hour` : "No hourly rate configured"}
            {report.invoiceNumber ? ` · Invoice ${report.invoiceNumber}` : ""}
            {page.lockedAtLabel ? ` · Locked ${page.lockedAtLabel}` : ""}
          </p>
        </div>
        <div className={styles.headerActions}>
          {isLocked ? (
            <Button variant="secondary" onClick={page.unlock.openDialog}>
              Unlock month
            </Button>
          ) : (
            <Button onClick={page.lock.openDialog}>Lock month</Button>
          )}
        </div>
      </header>

      {isLocked && (
        <div className={styles.lockedBanner}>
          This month is locked. Totals come from the saved snapshot and all edits are disabled until you unlock it.
        </div>
      )}

      <section className={styles.metrics} aria-label="Month totals">
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Tracked</span>
          <span className={styles.metricValue}>{formatMinutes(report.totals.trackedMinutes)}</span>
          <span className={styles.metricHint}>from synced events</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Manual adjustments</span>
          <span className={styles.metricValue}>{formatSignedMinutes(report.totals.manualMinutes)}</span>
          <span className={styles.metricHint}>daily and monthly corrections</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Billed</span>
          <span className={styles.metricValue}>{formatMinutes(report.totals.billedMinutes)}</span>
          <span className={styles.metricHint}>tracked + manual</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Time amount</span>
          <span className={styles.metricValue}>{formatUsd(report.totals.amountUsd)}</span>
          <span className={styles.metricHint}>billed time × hourly rate</span>
        </div>
      </section>

      <section className={styles.invoicePanel} aria-label="Invoice totals">
        <div className={styles.invoiceItem}>
          <span className={styles.metricLabel}>Shipping, USD</span>
          <span className={styles.invoiceValueRow}>
            <span className={styles.invoiceValue}>{formatUsd(report.totals.shippingUsd)}</span>
            {!isLocked && (
              <Button size="sm" variant="secondary" onClick={page.openShipping}>
                Edit
              </Button>
            )}
          </span>
        </div>
        <div className={`${styles.invoiceItem} ${styles.invoiceTotal}`}>
          <span className={styles.metricLabel}>Invoice total</span>
          <span className={styles.invoiceValue}>{formatUsd(report.totals.totalUsd)}</span>
          <span className={styles.metricHint}>time amount + shipping</span>
        </div>
      </section>

      <div className={styles.sections}>
        <Card bodyClassName={styles.tabsCardBody}>
          <Tabs
            items={[
              {
                value: "monthly",
                label: "Monthly summary",
                count: report.rows.length,
                content: (
                  <div className={styles.tabPanel}>
                    <div className={styles.panelToolbar}>
                      <p className={styles.panelDescription}>
                        One row per key. Description and title are shared; notes and the monthly adjustment belong to this
                        month. Daily adjustments are edited in Daily breakdown.
                      </p>
                      {!isLocked && (
                        <Button size="sm" variant="secondary" onClick={page.openAddKey}>
                          Add monthly row
                        </Button>
                      )}
                    </div>
                    <DataTable
                      className={styles.embeddedTable}
                      data={report.rows}
                      columns={page.keyColumns}
                      getRowId={(row) => row.key}
                      emptyMessage="No keys for this month."
                    />
                  </div>
                ),
              },
              {
                value: "daily",
                label: "Daily breakdown",
                count: report.daily.length,
                content: (
                  <div className={styles.tabPanel}>
                    <div className={styles.panelToolbar}>
                      <p className={styles.panelDescription}>
                        Tracked time by day and key, with manual corrections, descriptions and activity details.
                      </p>
                      {!isLocked && (
                        <Button size="sm" variant="secondary" onClick={page.openAddDaily}>
                          Add daily adjustment
                        </Button>
                      )}
                    </div>
                    <DataTable
                      className={styles.embeddedTable}
                      data={report.daily}
                      columns={page.dailyColumns}
                      getRowId={(row) => `${row.date}|${row.key}`}
                      emptyMessage="No daily rows for this month."
                    />
                  </div>
                ),
              },
            ] satisfies TabsItem[]}
          />
        </Card>
      </div>

      <MonthKeyDialog
        month={month}
        open={page.keyDialog.open}
        row={page.keyDialog.row}
        onOpenChange={page.keyDialog.onOpenChange}
      />

      <DailyEntryDialog
        month={month}
        open={page.dailyDialog.open}
        row={page.dailyDialog.row}
        onOpenChange={page.dailyDialog.onOpenChange}
      />

      <InvoiceShippingDialog
        month={month}
        open={page.shippingDialog.open}
        onOpenChange={page.shippingDialog.onOpenChange}
        shippingUsd={report.totals.shippingUsd}
      />

      <ActivityDialog
        open={page.activityDialog.open}
        onOpenChange={page.activityDialog.onOpenChange}
        label={page.activityDialog.label}
        activity={page.activityDialog.activity}
      />

      <Dialog
        open={page.lock.isOpen}
        onOpenChange={page.lock.setOpen}
        title={`Lock ${monthLabel}`}
        description="A snapshot of the report is stored and edits are disabled until the month is unlocked."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => page.lock.setOpen(false)} disabled={page.lock.saving}>
              Cancel
            </Button>
            <Button onClick={page.lock.confirm} disabled={page.lock.saving}>
              {page.lock.saving ? "Locking…" : "Lock month"}
            </Button>
          </>
        }
      >
        <div className={styles.dialogBody}>
          <Field label="Invoice number" hint="Optional. Shown on the report header.">
            <Input
              value={page.lock.invoiceNumber}
              onChange={(event) => page.lock.setInvoiceNumber(event.target.value)}
              placeholder="INV-2026-12"
            />
          </Field>
          <p className={styles.dialogText}>
            Invoice total: {formatUsd(report.totals.totalUsd)} (time {formatUsd(report.totals.amountUsd)} + shipping{" "}
            {formatUsd(report.totals.shippingUsd)}).
          </p>
          {page.lock.error && <p className={styles.dialogError}>{page.lock.error}</p>}
        </div>
      </Dialog>

      <Dialog
        open={page.unlock.isOpen}
        onOpenChange={page.unlock.setOpen}
        title={`Unlock ${monthLabel}`}
        description="The saved snapshot will be discarded and totals will be recomputed from current data."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => page.unlock.setOpen(false)} disabled={page.unlock.saving}>
              Cancel
            </Button>
            <Button variant="danger" onClick={page.unlock.confirm} disabled={page.unlock.saving}>
              {page.unlock.saving ? "Unlocking…" : "Unlock month"}
            </Button>
          </>
        }
      >
        <div className={styles.dialogBody}>
          <p className={styles.dialogText}>You will be able to edit this month again after unlocking.</p>
          {page.unlock.error && <p className={styles.dialogError}>{page.unlock.error}</p>}
        </div>
      </Dialog>
    </main>
  );
}
