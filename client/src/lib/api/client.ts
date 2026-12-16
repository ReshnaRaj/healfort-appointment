/**
 * Centralised API client for the NestJS backend.
 * - Same-origin (`/api/*`, proxied by Next.js) so HttpOnly cookies are sent automatically.
 * - On 401 it attempts ONE silent refresh (de-duplicated across concurrent calls), then retries.
 * - If the session cannot be refreshed it emits `auth:expired` so the UI can sign the user out.
 */
export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: string[], public code?: string, public existingId?: string) {
    super(message);
  }
}

export interface ApiResult<T> {
  data: T;
  meta?: { total: number; page: number; limit: number; totalPages: number };
}

/**
 * Clinic a Super Admin is acting in. Sent as X-Clinic-Id; the server re-checks it on every request and ignores it for anyone else.
 * Module-level so every caller (api, downloads, the CCTV player) uses the same context synchronously.
 */
let activeClinicId: string | null = null;
export const setActiveClinicId = (id: string | null) => { activeClinicId = id; };
export const getActiveClinicId = () => activeClinicId;
/** Endpoints that are not clinic-scoped never carry the header. */
const CLINIC_AGNOSTIC = ['/auth/', '/admin/clinics'];
export function clinicHeaders(path = ''): Record<string, string> {
  if (!activeClinicId || CLINIC_AGNOSTIC.some((p) => path.startsWith(p))) return {};
  return { 'X-Clinic-Id': activeClinicId };
}

type Query = Record<string, string | number | boolean | undefined | null>;
const BASE = '/api';
const NO_REFRESH = ['/auth/login', '/auth/refresh', '/auth/logout', '/auth/forgot-password', '/auth/reset-password'];

let refreshing: Promise<boolean> | null = null;
function refreshSession(): Promise<boolean> {
  refreshing ??= fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'include' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => { setTimeout(() => (refreshing = null), 0); });
  return refreshing;
}

export function buildUrl(path: string, query?: Query) {
  const qs = new URLSearchParams();
  Object.entries(query ?? {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') qs.set(k, String(v)); });
  const s = qs.toString();
  return `${BASE}${path}${s ? `?${s}` : ''}`;
}

async function request<T>(method: string, path: string, opts: { query?: Query; body?: unknown; signal?: AbortSignal } = {}, retry = true): Promise<ApiResult<T>> {
  const res = await fetch(buildUrl(path, opts.query), {
    method,
    credentials: 'include',
    headers: { ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...clinicHeaders(path) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    signal: opts.signal,
    cache: 'no-store',
  });

  if (res.status === 401 && retry && !NO_REFRESH.includes(path)) {
    if (await refreshSession()) return request<T>(method, path, opts, false);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('auth:expired'));
    throw new ApiError(401, 'Your session has expired. Please sign in again.');
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = json?.message;
    const details = Array.isArray(msg) ? msg : undefined;
    throw new ApiError(res.status, Array.isArray(msg) ? msg[0] : msg || `Request failed (${res.status})`, details, json?.code, json?.existingId);
  }
  return { data: json?.data as T, meta: json?.meta };
}

export const api = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) => request<T>('GET', path, { query, signal }),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, { body: body ?? {} }),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, { body: body ?? {} }),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, { body: body ?? {} }),
  delete: <T>(path: string) => request<T>('DELETE', path),
};

/** Triggers a browser download of a CSV endpoint (cookies carry auth). */
export async function downloadFile(path: string, query: Query, filename: string) {
  const res = await fetch(buildUrl(path, query), { credentials: 'include', headers: clinicHeaders(path) });
  if (!res.ok) throw new ApiError(res.status, 'Export failed');
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}
