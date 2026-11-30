// Server-side emit to the worker's POST /internal/emit. Never throws: a missing worker
// must not break a request (same shape as apps/web/lib/realtime.ts in G5).
export async function emitRealtime(room: string, event: string, payload: unknown): Promise<void> {
  const url = process.env.REALTIME_INTERNAL_URL?.trim().replace(/\/+$/, '') || 'http://localhost:4001';
  try {
    await fetch(`${url}/internal/emit`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-internal-secret': process.env.INTERNAL_SECRET || 'dev-only-internal-secret',
      },
      body: JSON.stringify({ room, event, payload }),
    });
  } catch {
    console.warn(`[realtime] worker unreachable; event ${event} not delivered`);
  }
}
