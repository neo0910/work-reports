import { useEffect, useState } from "react";
import { errorMessage } from "../../../shared/api/client";
import { useUpdateShipping } from "../../../shared/api/mutations";

export type InvoiceShippingDialogProps = {
  month: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shippingUsd: number;
};

export function useInvoiceShippingDialog({ month, open, onOpenChange, shippingUsd }: InvoiceShippingDialogProps) {
  const updateShipping = useUpdateShipping();
  const [value, setValue] = useState("0");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setValue(String(shippingUsd));
    setError(null);
  }, [open, shippingUsd]);

  const handleSubmit = async () => {
    const trimmed = value.trim();
    const amount = Number(trimmed);
    if (trimmed === "" || !Number.isFinite(amount) || amount < 0) {
      setError("Shipping must be a non-negative number.");
      return;
    }
    if (amount > 1_000_000) {
      setError("Shipping must be at most 1,000,000.");
      return;
    }
    setError(null);
    try {
      await updateShipping.mutateAsync({ month, shippingUsd: Math.round(amount * 100) / 100 });
      onOpenChange(false);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return {
    value,
    error,
    saving: updateShipping.isPending,
    setValue,
    handleSubmit,
    close: () => onOpenChange(false),
  };
}
