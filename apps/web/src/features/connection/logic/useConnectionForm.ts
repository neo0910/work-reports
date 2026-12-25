import { useState, type FormEvent } from "react";
import { useConnectionContext } from "../../../shared/api/ConnectionProvider";
import { normalizeConnection } from "../../../shared/api/connection";

export type ConnectionStatus = {
  tone: "neutral" | "success" | "danger";
  text: string;
};

export function useConnectionForm() {
  const { connection, save } = useConnectionContext();
  const [apiUrl, setApiUrl] = useState(connection.apiUrl);
  const [token, setToken] = useState(connection.token);
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [testing, setTesting] = useState(false);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const next = normalizeConnection({ apiUrl, token });
    if (!next.token) {
      setStatus({ tone: "danger", text: "Enter the API token before saving." });
      return;
    }
    save(next);
    setApiUrl(next.apiUrl);
    setStatus({ tone: "success", text: "Connection saved." });
  };

  const handleTest = async () => {
    const next = normalizeConnection({ apiUrl, token });
    setTesting(true);
    setStatus({ tone: "neutral", text: "Checking API…" });
    try {
      const health = await fetch(`${next.apiUrl}/api/health`);
      if (!health.ok) throw new Error(`API health check failed (HTTP ${health.status}).`);
      const months = await fetch(`${next.apiUrl}/api/months`, {
        headers: next.token ? { authorization: `Bearer ${next.token}` } : {},
      });
      if (months.status === 401) {
        setStatus({ tone: "danger", text: "API is reachable, but the token was rejected (401)." });
        return;
      }
      if (!months.ok) throw new Error(`API responded with HTTP ${months.status}.`);
      setStatus({ tone: "success", text: "API is reachable and the token is accepted." });
    } catch (error) {
      setStatus({
        tone: "danger",
        text: error instanceof Error ? error.message : "Could not reach the API.",
      });
    } finally {
      setTesting(false);
    }
  };

  return {
    apiUrl,
    token,
    status,
    testing,
    setApiUrl,
    setToken,
    handleSubmit,
    handleTest,
  };
}
