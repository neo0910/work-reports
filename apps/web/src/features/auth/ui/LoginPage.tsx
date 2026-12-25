import { Button } from "../../../shared/ui/Button";
import { Card } from "../../../shared/ui/Card";
import { useLoginPage } from "../logic/useLoginPage";
import styles from "./LoginPage.module.css";

export function LoginPage() {
  const { providers, loadError, urlError, login } = useLoginPage();

  return (
    <main className={styles.root}>
      <div className={styles.inner}>
        <div className={styles.brand}>
          <span className={styles.mark}>WR</span>
          <div>
            <h1 className={styles.title}>Work Reports</h1>
            <p className={styles.subtitle}>Sign in to review your tracked time, edit reports and prepare invoices.</p>
          </div>
        </div>
        <Card>
          <div className={styles.actions}>
            {(urlError || loadError) && <p className={styles.error}>{urlError ? `Sign in was not completed: ${urlError}` : loadError}</p>}
            <Button onClick={() => login("google")} disabled={providers ? !providers.google : false}>
              Continue with Google
            </Button>
            <Button variant="secondary" onClick={() => login("github")} disabled={providers ? !providers.github : false}>
              Continue with GitHub
            </Button>
            {providers && !providers.google && !providers.github && !loadError && (
              <p className={styles.hint}>No OAuth providers are configured on the API yet.</p>
            )}
          </div>
        </Card>
      </div>
    </main>
  );
}
