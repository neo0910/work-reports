import { Link } from "@tanstack/react-router";
import { errorMessage } from "../../../shared/api/client";
import { useMonthsQuery } from "../../../shared/api/queries";
import { formatMonthLabel } from "../../../shared/lib/format";
import { Badge, type BadgeTone } from "../../../shared/ui/Badge";
import styles from "./MonthsPage.module.css";

function statusTone(status: string): BadgeTone {
  if (status === "open") return "success";
  if (status === "locked") return "accent";
  return "neutral";
}

export function MonthsPage() {
  const { data, isLoading, error } = useMonthsQuery();

  if (isLoading) {
    return (
      <main className={styles.page}>
        <p className={styles.state}>Loading months…</p>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className={styles.page}>
        <div className={styles.error}>
          <p>{error ? errorMessage(error) : "Failed to load months."}</p>
          <Link to="/settings" className={styles.settingsLink}>
            Open connection settings
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Months</h1>
        <p className={styles.subtitle}>Select a month to review its report, edit minutes and manage notes.</p>
      </header>

      {data.months.length === 0 ? (
        <p className={styles.state}>No months yet. Sync some events first.</p>
      ) : (
        <ul className={styles.list}>
          {data.months.map((item) => (
            <li key={item.month}>
              <Link to="/months/$month" params={{ month: item.month }} className={styles.item}>
                <div>
                  <span className={styles.month}>{formatMonthLabel(item.month)}</span>
                  <span className={styles.code}>{item.month}</span>
                </div>
                <div className={styles.itemMeta}>
                  <Badge tone={statusTone(item.status)}>{item.status}</Badge>
                  <span className={styles.arrow}>→</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
