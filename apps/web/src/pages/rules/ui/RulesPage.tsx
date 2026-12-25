import { errorMessage } from "../../../shared/api/client";
import { formatDateTime } from "../../../shared/lib/format";
import { Button } from "../../../shared/ui/Button";
import { CopyButton } from "../../../shared/ui/CopyButton";
import { Card } from "../../../shared/ui/Card";
import { Field } from "../../../shared/ui/Field";
import { Input } from "../../../shared/ui/Input";
import { useRulesPage } from "../logic/useRulesPage";
import styles from "./RulesPage.module.css";

export function RulesPage() {
  const page = useRulesPage();
  const { config, isLoading, error, draft, dirty, message, saving } = page;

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
          <h1 className={styles.title}>Rules</h1>
          <p className={styles.subtitle}>
            Rules applied when tracked time is calculated. Save to apply them to every month.
          </p>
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
        <Card
          title="Overrides"
          description="Reassign a time window to another key. Use key exclude to stop counting work that should not be billed."
        >
          <div className={styles.addGrid}>
            <Field label="From">
              <Input
                type="datetime-local"
                value={page.overrideForm.from}
                onChange={(event) => page.setOverrideForm({ ...page.overrideForm, from: event.target.value })}
              />
            </Field>
            <Field label="To">
              <Input
                type="datetime-local"
                value={page.overrideForm.to}
                onChange={(event) => page.setOverrideForm({ ...page.overrideForm, to: event.target.value })}
              />
            </Field>
            <Field label="Key">
              <Input
                value={page.overrideForm.key}
                onChange={(event) => page.setOverrideForm({ ...page.overrideForm, key: event.target.value })}
                placeholder="STY-123 or exclude"
              />
            </Field>
            <Field label="Note">
              <Input
                value={page.overrideForm.note}
                onChange={(event) => page.setOverrideForm({ ...page.overrideForm, note: event.target.value })}
                placeholder="Optional"
              />
            </Field>
            <div className={styles.addAction}>
              <Button variant="secondary" onClick={page.addOverride}>
                Add override
              </Button>
            </div>
          </div>

          {draft.overrides.length === 0 ? (
            <p className={styles.empty}>No overrides yet.</p>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>From</th>
                    <th>To</th>
                    <th>Key</th>
                    <th>Note</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {draft.overrides.map((rule, index) => (
                    <tr key={`${rule.from}-${rule.to}-${rule.key}-${index}`}>
                      <td data-label="From">{formatDateTime(rule.from)}</td>
                      <td data-label="To">{formatDateTime(rule.to)}</td>
                      <td data-label="Key"><span className={styles.keyCell}><span className={styles.mono}>{rule.key}</span><CopyButton value={rule.key} /></span></td>
                      <td data-label="Note">{rule.note || "—"}</td>
                      <td className={styles.removeCell}>
                        <Button size="sm" variant="danger" onClick={() => page.removeOverride(index)}>
                          Remove
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Merge" description="Move one key's time on a specific day into another key.">
          <div className={styles.addGrid}>
            <Field label="Date">
              <Input
                type="date"
                value={page.mergeForm.date}
                onChange={(event) => page.setMergeForm({ ...page.mergeForm, date: event.target.value })}
              />
            </Field>
            <Field label="Key">
              <Input
                value={page.mergeForm.key}
                onChange={(event) => page.setMergeForm({ ...page.mergeForm, key: event.target.value })}
                placeholder="STY-123"
              />
            </Field>
            <Field label="Into key">
              <Input
                value={page.mergeForm.to}
                onChange={(event) => page.setMergeForm({ ...page.mergeForm, to: event.target.value })}
                placeholder="STY-456"
              />
            </Field>
            <div className={styles.addAction}>
              <Button variant="secondary" onClick={page.addMerge}>
                Add merge
              </Button>
            </div>
          </div>

          {draft.merge.length === 0 ? (
            <p className={styles.empty}>No merge rules yet.</p>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Key</th>
                    <th>Into key</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {draft.merge.map((rule, index) => (
                    <tr key={`${rule.date}-${rule.key}-${index}`}>
                      <td data-label="Date">{rule.date}</td>
                      <td data-label="Key"><span className={styles.keyCell}><span className={styles.mono}>{rule.key}</span><CopyButton value={rule.key} /></span></td>
                      <td data-label="Into key"><span className={styles.keyCell}><span className={styles.mono}>{rule.to}</span><CopyButton value={rule.to} /></span></td>
                      <td className={styles.removeCell}>
                        <Button size="sm" variant="danger" onClick={() => page.removeMerge(index)}>
                          Remove
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Drop" description="Completely ignore one key on a specific day.">
          <div className={styles.addGrid}>
            <Field label="Date">
              <Input
                type="date"
                value={page.dropForm.date}
                onChange={(event) => page.setDropForm({ ...page.dropForm, date: event.target.value })}
              />
            </Field>
            <Field label="Key">
              <Input
                value={page.dropForm.key}
                onChange={(event) => page.setDropForm({ ...page.dropForm, key: event.target.value })}
                placeholder="STY-123"
              />
            </Field>
            <div className={styles.addAction}>
              <Button variant="secondary" onClick={page.addDrop}>
                Add drop
              </Button>
            </div>
          </div>

          {draft.drop.length === 0 ? (
            <p className={styles.empty}>No drop rules yet.</p>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Key</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {draft.drop.map((rule, index) => (
                    <tr key={`${rule.date}-${rule.key}-${index}`}>
                      <td data-label="Date">{rule.date}</td>
                      <td data-label="Key"><span className={styles.keyCell}><span className={styles.mono}>{rule.key}</span><CopyButton value={rule.key} /></span></td>
                      <td className={styles.removeCell}>
                        <Button size="sm" variant="danger" onClick={() => page.removeDrop(index)}>
                          Remove
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </main>
  );
}
