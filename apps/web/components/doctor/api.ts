'use client';
// Doctor-app fetch helpers. The G5 session cookie identifies the doctor; no extra headers needed.
import { fetchJson, type FetchJsonResult } from '@/lib/fetchJson';

export function getJson<T>(url: string): Promise<FetchJsonResult<T>> {
  return fetchJson<T>(url, { cache: 'no-store' });
}

export function sendJson<T>(url: string, method: 'POST' | 'PATCH' | 'PUT', body?: unknown): Promise<FetchJsonResult<T>> {
  return fetchJson<T>(url, {
    method,
    ...(body !== undefined ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
}

/** True when the API says the session is missing/expired (send the doctor back to login). */
export function isUnauthenticated(r: FetchJsonResult<unknown>): boolean {
  return !r.ok && 'status' in r && r.status === 401;
}

export async function logout(): Promise<void> {
  await fetchJson('/api/auth/logout?area=doctor', { method: 'POST' });
}
