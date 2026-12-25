import { Button } from "../../../shared/ui/Button";
import { Dialog } from "../../../shared/ui/Dialog";
import { Field } from "../../../shared/ui/Field";
import { Input } from "../../../shared/ui/Input";
import { Textarea } from "../../../shared/ui/Textarea";
import { useDailyEntryDialog, type DailyEntryDialogProps } from "../logic/useDailyEntryDialog";
import styles from "./DailyEntryDialog.module.css";

export function DailyEntryDialog(props: DailyEntryDialogProps) {
  const {
    isEdit,
    dialogTitle,
    dialogDescription,
    date,
    key: keyValue,
    manualMinutes,
    description,
    error,
    saving,
    setDate,
    setKey,
    setManualMinutes,
    setDescription,
    handleSubmit,
    close,
  } = useDailyEntryDialog(props);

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
      footer={footer}
    >
      <div className={styles.form}>
        <div className={styles.row}>
          <Field label="Date">
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} disabled={isEdit} />
          </Field>
          <Field label="Key">
            <Input value={keyValue} onChange={(event) => setKey(event.target.value)} disabled={isEdit} placeholder="STY-123" />
          </Field>
        </div>
        <Field label="Manual adjustment (minutes)" hint="Negative values subtract time; positive values add time.">
          <Input
            type="number"
            step={1}
            value={manualMinutes}
            onChange={(event) => setManualMinutes(event.target.value)}
          />
        </Field>
        <Field label="Description" hint="Daily description; empty falls back to the key description.">
          <Textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} />
        </Field>
        {error && <p className={styles.error}>{error}</p>}
      </div>
    </Dialog>
  );
}
