import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createApiClient, type ApiClient } from "./client";
import { defaultApiUrl } from "./connection";

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  avatarUrl?: string | null;
};

type AuthStatus = "loading" | "authenticated" | "anonymous";

type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser | null;
  accessToken: string;
  apiUrl: string;
  client: ApiClient;
  login: (provider: "google" | "github") => void;
  exchangeCode: (code: string) => Promise<AuthUser>;
  refresh: () => Promise<boolean>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const apiUrl = useMemo(defaultApiUrl, []);
  const [accessToken, setAccessToken] = useState("");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const client = useMemo(() => createApiClient(apiUrl, accessToken), [apiUrl, accessToken]);

  const refresh = useCallback(async (): Promise<boolean> => {
    try {
      const response = await fetch(`${apiUrl}/api/auth/refresh`, { method: "POST", credentials: "include" });
      if (!response.ok) throw new Error("no session");
      const body = (await response.json()) as { accessToken: string; user: AuthUser };
      setAccessToken(body.accessToken);
      setUser(body.user);
      setStatus("authenticated");
      return true;
    } catch {
      setAccessToken("");
      setUser(null);
      setStatus("anonymous");
      return false;
    }
  }, [apiUrl]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (status !== "authenticated") return;
    const timer = window.setInterval(() => void refresh(), 10 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [refresh, status]);

  const login = useCallback(
    (provider: "google" | "github") => {
      window.location.href = `${apiUrl}/api/auth/${provider}`;
    },
    [apiUrl],
  );

  const exchangeCode = useCallback(
    async (code: string): Promise<AuthUser> => {
      const response = await fetch(`${apiUrl}/api/auth/exchange`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (!response.ok) throw new Error(response.status === 400 ? "Login link is invalid or expired." : `Login failed (HTTP ${response.status}).`);
      const body = (await response.json()) as { accessToken: string; user: AuthUser };
      setAccessToken(body.accessToken);
      setUser(body.user);
      setStatus("authenticated");
      return body.user;
    },
    [apiUrl],
  );

  const logout = useCallback(async () => {
    try {
      await fetch(`${apiUrl}/api/auth/logout`, { method: "POST", credentials: "include" });
    } catch {}
    setAccessToken("");
    setUser(null);
    setStatus("anonymous");
    queryClient.clear();
  }, [apiUrl, queryClient]);

  const value = useMemo(
    () => ({ status, user, accessToken, apiUrl, client, login, exchangeCode, refresh, logout }),
    [status, user, accessToken, apiUrl, client, login, exchangeCode, refresh, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

export function useApi(): ApiClient {
  return useAuth().client;
}

export const ConnectionProvider = AuthProvider;
