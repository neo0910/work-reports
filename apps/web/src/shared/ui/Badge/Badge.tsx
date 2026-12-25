import { cn } from "../../lib/cn";
import styles from "./styles.module.css";

export type BadgeTone = "neutral" | "accent" | "success" | "danger";

export type BadgeProps = {
  tone?: BadgeTone;
  children: string;
  className?: string;
};

export function Badge({ tone = "neutral", children, className }: BadgeProps) {
  return <span className={cn(styles.badge, styles[tone], className)}>{children}</span>;
}
