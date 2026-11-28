// Client-side fetch helper. On a KEY_NOT_SET response it returns { keyNotSet: { key, feature } }
// so any screen can render <KeyNotSet keyName={r.keyNotSet.key} feature={r.keyNotSet.feature} />.
export type FetchJsonResult<T> =
  | { ok: true; data: T }
  | { ok: false; keyNotSet: { key: string; feature: string } }
  | { ok: false; error: string; status: number; body?: unknown };

export async function fetchJson<T>(input: RequestInfo | URL, init?: RequestInit): Promise<FetchJsonResult<T>> {
  let res: Response;
  try {
    res = await fetch(input, init);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error', status: 0 };
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // non-JSON body
  }
  if (res.ok) return { ok: true, data: body as T };
  const b = (body ?? {}) as { error?: string; key?: string; feature?: string };
  if (b.error === 'KEY_NOT_SET' && b.key) {
    return { ok: false, keyNotSet: { key: b.key, feature: b.feature ?? '' } };
  }
  return { ok: false, error: b.error ?? res.statusText, status: res.status, body };
}
