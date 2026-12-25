import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "../../../shared/api/client";
import { useAuth } from "../../../shared/api/ConnectionProvider";

export type CliToken = {
  id: string;
  name: string;
  tokenPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export function useCliTokens() {
  const { apiUrl, accessToken, status } = useAuth();
  const [tokens, setTokens] = useState<CliToken[]>([]);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const headers = useCallback(
    (json = false): HeadersInit => ({
      authorization: `Bearer ${accessToken}`,
      ...(json ? { "content-type": "application/json" } : {}),
    }),
    [accessToken],
  );

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const response = await fetch(`${apiUrl}/api/tokens`, { headers: headers() });
      if (!response.ok) throw new Error(`Loading tokens failed (HTTP ${response.status})`);
      const body = (await response.json()) as { tokens: CliToken[] };
      setTokens(body.tokens);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [accessToken, apiUrl, headers]);

  useEffect(() => {
    if (status === "authenticated") void load();
  }, [load, status]);

  const create = async () => {
    if (!name.trim()) {
      setError("Enter a token name, for example CLI login.");
      return;
    }
    setError(null);
    setCreated(null);
    try {
      const response = await fetch(`${apiUrl}/api/tokens`, {
        method: "POST",
        headers: headers(true),
        body: JSON.stringify({ name: name.trim() }),
      });
      if (!response.ok) throw new Error(`Creating token failed (HTTP ${response.status})`);
      const body = (await response.json()) as { token: string };
      setCreated(body.token);
      setName("");
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const revoke = async (id: string) => {
    setError(null);
    try {
      const response = await fetch(`${apiUrl}/api/tokens/${id}`, { method: "DELETE", headers: headers() });
      if (!response.ok) throw new Error(`Revoking token failed (HTTP ${response.status})`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return { tokens, loading, name, setName, created, error, create, revoke, reload: load };
}
