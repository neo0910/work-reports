import { ConnectionForm } from "../../../features/connection";
import { errorMessage } from "../../../shared/api/client";
import { Button } from "../../../shared/ui/Button";
import { Card } from "../../../shared/ui/Card";
import { Field } from "../../../shared/ui/Field";
import { Input } from "../../../shared/ui/Input";
import { useSettingsPage } from "../logic/useSettingsPage";
import styles from "./SettingsPage.module.css";

export function SettingsPage() {
  const page = useSettingsPage();
  const { config, isLoading, error, form, dirty, message, saving } = page;

  if (isLoading) {
    return (
      <main className={styles.page}>
        <p className={styles.state}>Loading config…</p>
      </main>
    );
  }

  if (error || !config) {
    return (
      <main className={styles.page}>
        <div className={styles.errorBox}>
          <p>{error ? errorMessage(error) : "Failed to load config."}</p>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Settings</h1>
          <p className={styles.subtitle}>Billing rate, timezone, tracking and the browser API connection.</p>
        </div>
        <div className={styles.saveBar}>
          {dirty && <span className={styles.dirty}>Unsaved changes</span>}
          <Button variant="secondary" onClick={page.discard} disabled={!dirty || saving}>
            Discard
          </Button>
          <Button onClick={page.save} disabled={!dirty || saving}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </header>

      {message && <p className={`${styles.message} ${styles[message.tone]}`}>{message.text}</p>}

      <div className={styles.sections}>
        <Card title="General" description="Shared across all months.">
          <div className={styles.grid2}>
            <Field label="Hourly rate, USD" hint="Leave empty to disable amounts.">
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.rateUsd}
                onChange={(event) => page.updateField("rateUsd", event.target.value)}
                placeholder="38"
              />
            </Field>
            <Field label="Base timezone" hint="IANA timezone, for example Europe/Berlin.">
              <Input
                value={form.timezone}
                onChange={(event) => page.updateField("timezone", event.target.value)}
                placeholder="Europe/Berlin"
              />
            </Field>
          </div>
        </Card>

        <Card title="Tracking" description="How events are turned into tracked time.">
          <div className={styles.grid3}>
            <Field label="Idle break, minutes" hint="Silence longer than this is not counted.">
              <Input
                type="number"
                step="1"
                min="1"
                value={form.idleMinutes}
                onChange={(event) => page.updateField("idleMinutes", event.target.value)}
                placeholder="20"
              />
            </Field>
            <Field label="Ticket keys" hint="Comma-separated prefixes, for example STY, ABC.">
              <Input
                value={form.ticketKeys}
                onChange={(event) => page.updateField("ticketKeys", event.target.value)}
                placeholder="STY"
              />
            </Field>
            <Field label="No-ticket key" hint="Key used when a branch has no ticket.">
              <Input
                value={form.noTicketKey}
                onChange={(event) => page.updateField("noTicketKey", event.target.value)}
                placeholder="no-ticket"
              />
            </Field>
          </div>
        </Card>

        <Card
          title="Timezone history"
          description="Earlier time zones: for a moment, the latest entry whose switch instant is after that moment wins; otherwise the base timezone applies."
          actions={
            <Button size="sm" variant="secondary" onClick={page.addHistoryEntry}>
              Add entry
            </Button>
          }
        >
          {form.timezoneHistory.length === 0 ? (
            <p className={styles.empty}>No history entries — the base timezone is used for all moments.</p>
          ) : (
            <div className={styles.historyList}>
              {form.timezoneHistory.map((entry, index) => (
                <div key={index} className={styles.historyRow}>
                  <Field label="Switch instant (local time)">
                    <Input
                      type="datetime-local"
                      value={entry.before}
                      onChange={(event) => page.updateHistoryEntry(index, { before: event.target.value })}
                    />
                  </Field>
                  <Field label="Time zone before the switch">
                    <Input
                      value={entry.timezone}
                      onChange={(event) => page.updateHistoryEntry(index, { timezone: event.target.value })}
                      placeholder="Europe/Minsk"
                    />
                  </Field>
                  <div className={styles.historyAction}>
                    <Button size="sm" variant="danger" onClick={() => page.removeHistoryEntry(index)}>
                      Remove
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card
          title="API connection"
          description="The URL and token are stored in this browser only and are not committed to the repository."
        >
          <div className={styles.connection}>
            <ConnectionForm />
          </div>
        </Card>
      </div>
    </main>
  );
}
