export type Connection = {
  apiUrl: string;
  token: string;
};

export const CONNECTION_STORAGE_KEY = "work-reports.connection.v1";

function envValue(name: string): string | undefined {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  return env?.[name];
}

export function defaultConnection(): Connection {
  return normalizeConnection({
    apiUrl: envValue("VITE_API_URL") ?? "http://localhost:3000",
    token: envValue("VITE_API_TOKEN") ?? "",
  });
}

export function normalizeConnection(input: { apiUrl?: string; token?: string }): Connection {
  const apiUrl = (input.apiUrl ?? "").trim().replace(/\/+$/, "");
  return {
    apiUrl: apiUrl || "http://localhost:3000",
    token: (input.token ?? "").trim(),
  };
}

export function parseStoredConnection(raw: string | null, fallback: Connection): Connection {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as { apiUrl?: unknown; token?: unknown };
    if (!parsed || typeof parsed !== "object") return fallback;
    return normalizeConnection({
      apiUrl: typeof parsed.apiUrl === "string" && parsed.apiUrl.trim() ? parsed.apiUrl : fallback.apiUrl,
      token: typeof parsed.token === "string" ? parsed.token : fallback.token,
    });
  } catch {
    return fallback;
  }
}

export function loadConnection(): Connection {
  const fallback = defaultConnection();
  if (typeof localStorage === "undefined") return fallback;
  try {
    return parseStoredConnection(localStorage.getItem(CONNECTION_STORAGE_KEY), fallback);
  } catch {
    return fallback;
  }
}

export function saveConnection(connection: Connection): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(CONNECTION_STORAGE_KEY, JSON.stringify(normalizeConnection(connection)));
}
