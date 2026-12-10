import { APP_CONFIG } from '../config/appConfig';
import type { HealthStatus } from '../models/domain';

export class ApiError extends Error {
  readonly code: string;
  readonly status?: number;
  readonly details: Record<string, unknown>;

  constructor(
    code: string,
    message: string,
    status?: number,
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const url = `${APP_CONFIG.apiBaseUrl}${path}`;
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });

  const isJson = response.headers
    .get('content-type')
    ?.includes('application/json');
  const payload = isJson ? await response.json() : null;

  if (!response.ok) {
    if (
      payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      payload.error
    ) {
      const err = payload.error as {
        code?: string;
        message?: string;
        details?: Record<string, unknown>;
      };
      throw new ApiError(
        err.code ?? 'API_ERROR',
        err.message ?? 'Request failed.',
        response.status,
        err.details ?? {},
      );
    }
    throw new ApiError(
      'HTTP_ERROR',
      `Request failed with status ${response.status}`,
      response.status,
    );
  }

  return payload as T;
}

export function fetchHealth(): Promise<HealthStatus> {
  return apiRequest<HealthStatus>('/health');
}
