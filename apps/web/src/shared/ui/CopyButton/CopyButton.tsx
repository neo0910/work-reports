import { cn } from "../../lib/cn";
import { useCopyButton } from "./logic/useCopyButton";
import styles from "./styles.module.css";

export type CopyButtonProps = {
  value: string;
  label?: string;
  className?: string;
};

export function CopyButton({ value, label = "Copy key", className }: CopyButtonProps) {
  const { copied, handleCopy, title } = useCopyButton(value, label);

  return (
    <button
      type="button"
      className={cn(styles.button, copied && styles.copied, className)}
      onClick={handleCopy}
      title={title}
      aria-label={title}
    >
      {copied ? (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <path d="M20 6 9 17l-5-5" />
        </svg>
      ) : (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <rect x="9" y="9" width="13" height="13" rx="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      )}
    </button>
  );
}
