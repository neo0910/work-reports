import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";
import styles from "./styles.module.css";

export type TextareaProps = Omit<ComponentProps<"textarea">, "className"> & {
  className?: string;
  invalid?: boolean;
};

export function Textarea({ className, invalid, rows = 3, ...rest }: TextareaProps) {
  return <textarea className={cn(styles.textarea, invalid && styles.invalid, className)} rows={rows} {...rest} />;
}
