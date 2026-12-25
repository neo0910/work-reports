import { Button } from "../../../shared/ui/Button";
import { Field } from "../../../shared/ui/Field";
import { Input } from "../../../shared/ui/Input";
import { useConnectionForm } from "../logic/useConnectionForm";
import styles from "./ConnectionForm.module.css";

export type ConnectionFormProps = {
  submitLabel?: string;
};

export function ConnectionForm({ submitLabel = "Save connection" }: ConnectionFormProps) {
  const { apiUrl, token, status, testing, setApiUrl, setToken, handleSubmit, handleTest } = useConnectionForm();

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <Field label="API URL" hint="Base URL of the Work Reports API, without /api.">
        <Input
          value={apiUrl}
          onChange={(event) => setApiUrl(event.target.value)}
          placeholder="http://localhost:3000"
          autoComplete="url"
        />
      </Field>
      <Field label="API token" hint="Stored only in this browser (localStorage).">
        <Input
          type="password"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          placeholder="Bearer token"
          autoComplete="off"
        />
      </Field>
      {status && <p className={`${styles.status} ${styles[status.tone]}`}>{status.text}</p>}
      <div className={styles.actions}>
        <Button type="submit">{submitLabel}</Button>
        <Button type="button" variant="secondary" onClick={handleTest} disabled={testing}>
          {testing ? "Testing…" : "Test connection"}
        </Button>
      </div>
    </form>
  );
}
