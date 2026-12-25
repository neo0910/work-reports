import { Input as BaseInput } from "@base-ui/react/input";
import { cn } from "../../lib/cn";
import styles from "./styles.module.css";
import type { InputProps } from "./types";

export function Input({ className, invalid, ...rest }: InputProps) {
  return <BaseInput className={cn(styles.input, invalid && styles.invalid, className)} {...rest} />;
}
