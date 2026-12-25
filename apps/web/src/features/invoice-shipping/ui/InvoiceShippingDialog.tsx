import { Button } from "../../../shared/ui/Button";
import { Dialog } from "../../../shared/ui/Dialog";
import { Field } from "../../../shared/ui/Field";
import { Input } from "../../../shared/ui/Input";
import {
  useInvoiceShippingDialog,
  type InvoiceShippingDialogProps,
} from "../logic/useInvoiceShippingDialog";
import styles from "./InvoiceShippingDialog.module.css";

export function InvoiceShippingDialog(props: InvoiceShippingDialogProps) {
  const { value, error, saving, setValue, handleSubmit, close } = useInvoiceShippingDialog(props);

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Invoice shipping"
      description="Shipping is added on top of the tracked time amount in the invoice total."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <Field label="Shipping, USD" hint="Use 0 if the invoice has no shipping.">
          <Input
            type="number"
            step="0.01"
            min="0"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="0.00"
          />
        </Field>
        {error && <p className={styles.error}>{error}</p>}
      </div>
    </Dialog>
  );
}
