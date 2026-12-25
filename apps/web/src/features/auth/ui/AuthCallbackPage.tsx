import { Button } from "../../../shared/ui/Button";
import { useAuthCallback } from "../logic/useAuthCallback";
import styles from "./LoginPage.module.css";

export function AuthCallbackPage() {
  const { error, backToLogin } = useAuthCallback();

  return (
    <main className={styles.root}>
      <div className={styles.inner}>
        <div className={styles.brand}>
          <span className={styles.mark}>WR</span>
          <div>
            <h1 className={styles.title}>Work Reports</h1>
            <p className={styles.subtitle}>{error ? "Sign in failed." : "Signing you in…"}</p>
          </div>
        </div>
        {error && (
          <div className={styles.actions}>
            <p className={styles.error}>{error}</p>
            <Button onClick={backToLogin}>Back to sign in</Button>
          </div>
        )}
      </div>
    </main>
  );
}
