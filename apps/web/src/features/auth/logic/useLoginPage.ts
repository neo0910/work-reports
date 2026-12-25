import { useEffect, useState } from "react";
import { useAuth } from "../../../shared/api/ConnectionProvider";

type Providers = { google: boolean; github: boolean };

export function useLoginPage() {
  const { apiUrl, login } = useAuth();
  const [providers, setProviders] = useState<Providers | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const urlError = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("error") : null;

  useEffect(() => {
    let active = true;
    fetch(`${apiUrl}/api/auth/providers`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as Providers;
      })
      .then((data) => {
        if (active) setProviders(data);
      })
      .catch(() => {
        if (active) setLoadError("Could not reach the API. Check your connection and try again.");
      });
    return () => {
      active = false;
    };
  }, [apiUrl]);

  return { providers, loadError, urlError, login };
}
