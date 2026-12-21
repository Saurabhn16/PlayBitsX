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

async function send(method: string, path: string, body: unknown, token: string | null): Promise<Response> {
  return fetch(`${BASE_URL}${path}`, {
    method,
    credentials: 'include',
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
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
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) throw ApiError.from(res.status, (json as ApiErrorResponse | null)?.error);
  return json as T;
}

export const http = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
};

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong';
}
