import { hc } from "hono/client";
import type { AppType } from "@work-reports/api/app";

export type ApiClient = any;

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function createApiClient(apiUrl: string, accessToken: string): ApiClient {
  return hc<AppType>(apiUrl, {
    headers: accessToken ? { authorization: `Bearer ${accessToken}` } : {},
  }) as ApiClient;
}

export function apiError(status: number, action: string): ApiError {
  if (status === 401) return new ApiError(status, "Unauthorized — please sign in again.");
  if (status === 409) return new ApiError(status, "This month is locked.");
  return new ApiError(status, `${action} failed (HTTP ${status}).`);
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export type { AppType };
