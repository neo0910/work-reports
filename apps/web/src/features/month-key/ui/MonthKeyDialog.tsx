import { formatSignedMinutes } from "../../../shared/lib/format";
import { Button } from "../../../shared/ui/Button";
import { Dialog } from "../../../shared/ui/Dialog";
import { Field } from "../../../shared/ui/Field";
import { Input } from "../../../shared/ui/Input";
import { Textarea } from "../../../shared/ui/Textarea";
import { useMonthKeyDialog, type MonthKeyDialogProps } from "../logic/useMonthKeyDialog";
import styles from "./MonthKeyDialog.module.css";

function valueClassName(value: number | null): string | undefined {
  if (value === null || value === 0) return undefined;
  return value < 0 ? styles.negative : styles.positive;
}

export function MonthKeyDialog(props: MonthKeyDialogProps) {
  const {
    isEdit,
    dialogTitle,
    dialogDescription,
    key: keyValue,
    title,
    description,
    manualMinutes,
    parsedMonthManualMinutes,
    dailyManualMinutes,
    totalManualMinutes,
    notes,
    generatedNotes,
    error,
    saving,
    setKey,
    setTitle,
    setDescription,
    setManualMinutes,
    setNotes,
    handleSubmit,
    close,
  } = useMonthKeyDialog(props);

  const footer = (
    <>
      <Button variant="secondary" onClick={close} disabled={saving}>
        Cancel
      </Button>
      <Button onClick={handleSubmit} disabled={saving}>
        {saving ? "Saving…" : "Save"}
      </Button>
    </>
  );

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={dialogTitle}
      description={dialogDescription}
      size="lg"
      footer={footer}
    >
      <div className={styles.form}>
        <div className={styles.row}>
          <Field label="Key">
            <Input value={keyValue} onChange={(event) => setKey(event.target.value)} disabled={isEdit} placeholder="STY-123" />
          </Field>
          <Field label="Title" hint="Shown in tables; defaults to the key.">
            <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Short title" />
          </Field>
        </div>
        <Field label="Description" hint="Shared key description across all months.">
          <Textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} />
        </Field>
        <div className={styles.row}>
          <Field
            label="Monthly adjustment (minutes)"
            hint="Added on top of daily adjustments. Negative values subtract time; positive values add time."
          >
            <Input
              type="number"
              step={1}
              value={manualMinutes}
              onChange={(event) => setManualMinutes(event.target.value)}
            />
          </Field>
          <Field label="Notes" hint="Manual monthly notes. Leave empty to auto-generate from daily rows.">
            <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} />
          </Field>
        </div>
        <div className={styles.manualSummary}>
          <div className={styles.manualSummaryRow}>
            <span>Daily adjustments</span>
            <span className={valueClassName(dailyManualMinutes)}>{formatSignedMinutes(dailyManualMinutes)}</span>
          </div>
          <div className={styles.manualSummaryRow}>
            <span>Monthly adjustment</span>
            <span className={valueClassName(parsedMonthManualMinutes)}>
              {parsedMonthManualMinutes === null ? "—" : formatSignedMinutes(parsedMonthManualMinutes)}
            </span>
          </div>
          <div className={`${styles.manualSummaryRow} ${styles.manualSummaryTotal}`}>
            <span>Total manual</span>
            <span className={valueClassName(totalManualMinutes)}>
              {totalManualMinutes === null ? "—" : formatSignedMinutes(totalManualMinutes)}
            </span>
          </div>
        </div>
        {generatedNotes && (
          <Field label="Generated from daily rows" hint="Shown in the monthly table when manual notes are empty.">
            <div className={styles.generatedNotes}>{generatedNotes}</div>
          </Field>
        )}
        {error && <p className={styles.error}>{error}</p>}
      </div>
    </Dialog>
  );
}
