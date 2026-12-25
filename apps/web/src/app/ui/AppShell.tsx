import { Link, Outlet, useLocation } from "@tanstack/react-router";
import { LoginPage } from "../../features/auth";
import { useAuth } from "../../shared/api/ConnectionProvider";
import { Button } from "../../shared/ui/Button";
import { useAppShell } from "../logic/useAppShell";
import styles from "./AppShell.module.css";

export function AppShell() {
  const { status } = useAuth();
  const pathname = useLocation({ select: (location) => location.pathname });
  const { online, themeToggleLabel, themeIcon, toggleTheme } = useAppShell();

  if (status === "loading") {
    return (
      <main className={styles.loading}>
        <p>Loading Work Reports…</p>
      </main>
    );
  }

  const isCallback = pathname.endsWith("/auth/callback");
  if (status === "anonymous") {
    return isCallback ? <Outlet /> : <LoginPage />;
  }

  const activeLink = { className: `${styles.navLink} ${styles.navLinkActive}` };

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.inner}>
          <Link to="/months" className={styles.brand}>
            <span className={styles.mark}>WR</span>
            <span className={styles.brandText}>Work Reports</span>
          </Link>
          <nav className={styles.nav} aria-label="Main navigation">
            <Link to="/months" className={styles.navLink} activeProps={activeLink}>
              Months
            </Link>
            <Link to="/rules" className={styles.navLink} activeProps={activeLink}>
              Rules
            </Link>
            <Link to="/settings" className={styles.navLink} activeProps={activeLink}>
              Settings
            </Link>
          </nav>
          <Button variant="ghost" size="sm" onClick={toggleTheme} aria-label={themeToggleLabel} title={themeToggleLabel}>
            <span aria-hidden>{themeIcon}</span>
            <span className={styles.themeLabel}>{themeToggleLabel}</span>
          </Button>
        </div>
      </header>
      {!online && (
        <div className={styles.offlineBanner} role="status">
          You are offline. Cached pages remain available, but report data cannot be loaded or saved.
        </div>
      )}
      <Outlet />
    </div>
  );
}
