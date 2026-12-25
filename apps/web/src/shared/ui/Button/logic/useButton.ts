import { cn } from "../../../lib/cn";
import styles from "../styles.module.css";
import type { ButtonProps } from "../types";

export function useButton({ variant = "primary", size = "md", className, type = "button", ...rest }: ButtonProps) {
  return {
    buttonClasses: cn(styles.button, styles[variant], styles[size], className),
    buttonProps: { ...rest, type },
  };
}
