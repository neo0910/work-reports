import { Card } from "../../../shared/ui/Card";
import { ConnectionForm } from "./ConnectionForm";
import styles from "./ConnectionGate.module.css";

export function ConnectionGate() {
  return (
    <main className={styles.root}>
      <div className={styles.inner}>
        <div className={styles.brand}>
          <span className={styles.mark}>WR</span>
          <div>
            <h1 className={styles.title}>Work Reports</h1>
            <p className={styles.subtitle}>Connect this browser to your reporting API.</p>
          </div>
        </div>
        <Card>
          <ConnectionForm submitLabel="Connect" />
        </Card>
      </div>
    </main>
  );
}
