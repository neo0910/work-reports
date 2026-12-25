export type Connection = {
  apiUrl: string;
};

function envValue(name: string): string | undefined {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  return env?.[name];
}

export function normalizeApiUrl(raw?: string): string {
  const apiUrl = (raw ?? "").trim().replace(/\/+$/, "");
  return apiUrl || "http://localhost:3000";
}

export function defaultConnection(): Connection {
  return { apiUrl: normalizeApiUrl(envValue("VITE_API_URL") ?? "http://localhost:3000") };
}

export function defaultApiUrl(): string {
  return defaultConnection().apiUrl;
}
