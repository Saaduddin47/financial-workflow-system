import type { LoginInput, SessionResponse } from '@finance/shared';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// Kept in memory only, so injected scripts cannot read it from browser storage.
let accessToken: string | null = null;
let refreshInFlight: Promise<SessionResponse | null> | null = null;
let onSessionExpired: () => void = () => {};

export function setSessionExpiredHandler(handler: () => void): void {
  onSessionExpired = handler;
}

export async function login(input: LoginInput): Promise<SessionResponse> {
  const response = await send('/auth/login', { method: 'POST', body: JSON.stringify(input) });
  if (!response.ok) throw await toError(response);
  const session = (await response.json()) as SessionResponse;
  accessToken = session.accessToken;
  return session;
}

export async function logout(): Promise<void> {
  const response = await send('/auth/logout', { method: 'POST' });
  if (!response.ok) throw await toError(response);
  accessToken = null;
}

/**
 * Restores the session from the refresh cookie, or returns null when signed out.
 * The server treats a reused refresh token as theft, so refreshes must never overlap:
 * calls in this tab share one request, and a lock makes other tabs wait their turn.
 */
export function refreshSession(): Promise<SessionResponse | null> {
  refreshInFlight ??= withRefreshLock(requestRefresh).finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await request(path, init);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

/** Fetches a file and hands it to the browser to save. A plain link could not sign in. */
export async function download(path: string, fileName: string): Promise<void> {
  const response = await request(path);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Some browsers still read the file after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  let response = await send(path, init);
  if (response.status === 401) {
    if (!(await refreshSession())) {
      onSessionExpired();
      throw new ApiError(401, 'Your session has expired. Please sign in again.');
    }
    response = await send(path, init);
  }
  if (!response.ok) throw await toError(response);
  return response;
}

export function apiJson<T>(
  method: 'POST' | 'PUT' | 'PATCH',
  path: string,
  body: object,
): Promise<T> {
  return api<T>(path, { method, body: JSON.stringify(body) });
}

/** Leaves out empty values, so an unset filter is not sent at all. */
export function queryString(query: object): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query) as [string, unknown][]) {
    if (value !== undefined && value !== '') params.set(name, String(value));
  }
  return params.toString();
}

async function requestRefresh(): Promise<SessionResponse | null> {
  const response = await fetch('/api/auth/refresh', { method: 'POST' });
  if (response.status === 401) {
    accessToken = null;
    return null;
  }
  if (!response.ok) throw await toError(response);
  const session = (await response.json()) as SessionResponse;
  accessToken = session.accessToken;
  return session;
}

async function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  // The Web Locks API is missing on plain HTTP origins other than localhost.
  if (!globalThis.navigator?.locks) return task();
  return navigator.locks.request('finance-session-refresh', task);
}

function send(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  if (typeof init.body === 'string') headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  return fetch(`/api${path}`, { ...init, headers });
}

async function toError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null);
  const message =
    body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
      ? body.message
      : 'Something went wrong. Please try again.';
  return new ApiError(response.status, message);
}
