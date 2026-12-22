import type { ApiErrorBody, ApiErrorResponse } from '@bitlobby/contracts';

const BASE_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  static from(status: number, body: ApiErrorBody | undefined): ApiError {
    return new ApiError(status, body?.code ?? 'INTERNAL', body?.message ?? 'Request failed', body?.details);
  }
}

interface AuthHooks {
  getToken(): string | null;
  /** Refreshes the session; resolves to the new token or null when signed out. */
  refresh(): Promise<string | null>;
}

let authHooks: AuthHooks = { getToken: () => null, refresh: async () => null };

/** The auth module plugs its token handling in at startup. */
export function configureAuth(hooks: AuthHooks): void {
  authHooks = hooks;
}

const SERVER_UNAVAILABLE = "Can't reach the game server. Make sure the API is running, then try again.";

async function send(method: string, path: string, body: unknown, token: string | null): Promise<Response> {
  try {
    return await fetch(`${BASE_URL}${path}`, {
      method,
      credentials: 'include',
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    // Network failure: offline, DNS, or nothing listening.
    throw new ApiError(0, 'SERVER_UNAVAILABLE', SERVER_UNAVAILABLE);
  }
}

function parseJson(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/** JSON request with one transparent token refresh on 401. */
export async function request<T>(method: string, path: string, body?: unknown, options: { auth?: boolean } = {}): Promise<T> {
  const useAuth = options.auth ?? true;
  let res = await send(method, path, body, useAuth ? authHooks.getToken() : null);
  if (res.status === 401 && useAuth) {
    const token = await authHooks.refresh();
    if (token) res = await send(method, path, body, token);
  }
  if (res.status === 204) return undefined as T;
  const json = parseJson(await res.text());
  if (!res.ok) {
    const error = (json as ApiErrorResponse | null)?.error;
    // No API error body on a 5xx means a proxy answered for an API that is down.
    if (!error && res.status >= 500) throw new ApiError(res.status, 'SERVER_UNAVAILABLE', SERVER_UNAVAILABLE);
    throw ApiError.from(res.status, error);
  }
  return json as T;
}

export const http = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  put: <T>(path: string) => request<T>('PUT', path),
  delete: <T>(path: string) => request<T>('DELETE', path),
};

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong';
}
