import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";
import styles from "./styles.module.css";

export type SelectOption = {
  value: string;
  label: string;
};

export type SelectProps = Omit<ComponentProps<"select">, "className" | "children"> & {
  options: SelectOption[];
  className?: string;
  invalid?: boolean;
};

export function Select({ options, className, invalid, ...rest }: SelectProps) {
  return (
    <select className={cn(styles.select, invalid && styles.invalid, className)} {...rest}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
