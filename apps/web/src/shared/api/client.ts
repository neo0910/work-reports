import { hc } from "hono/client";
import type { AppType } from "@work-reports/api/app";
import type { Connection } from "./connection";

export type ApiClient = any;

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function createApiClient(connection: Connection): ApiClient {
  return hc<AppType>(connection.apiUrl, {
    headers: connection.token ? { authorization: `Bearer ${connection.token}` } : {},
  }) as ApiClient;
}

export function apiError(status: number, action: string): ApiError {
  if (status === 401) return new ApiError(status, "Unauthorized — check the API token in Settings.");
  if (status === 409) return new ApiError(status, "This month is locked.");
  return new ApiError(status, `${action} failed (HTTP ${status}).`);
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export type { AppType };
