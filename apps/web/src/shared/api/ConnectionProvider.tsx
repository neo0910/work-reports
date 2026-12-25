import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { createApiClient, type ApiClient } from "./client";
import { loadConnection, normalizeConnection, saveConnection, type Connection } from "./connection";

type ConnectionContextValue = {
  connection: Connection;
  client: ApiClient;
  save: (next: Connection) => void;
};

const ConnectionContext = createContext<ConnectionContextValue | null>(null);

export function ConnectionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [connection, setConnection] = useState<Connection>(loadConnection);
  const client = useMemo(() => createApiClient(connection), [connection]);

  const save = useCallback(
    (next: Connection) => {
      const normalized = normalizeConnection(next);
      saveConnection(normalized);
      queryClient.clear();
      setConnection(normalized);
    },
    [queryClient],
  );

  const value = useMemo(() => ({ connection, client, save }), [connection, client, save]);

  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>;
}

export function useConnectionContext(): ConnectionContextValue {
  const value = useContext(ConnectionContext);
  if (!value) throw new Error("useConnectionContext must be used inside ConnectionProvider");
  return value;
}

export function useConnection(): Connection {
  return useConnectionContext().connection;
}

export function useApi(): ApiClient {
  return useConnectionContext().client;
}
