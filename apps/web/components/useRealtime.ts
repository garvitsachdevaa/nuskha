'use client';
import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';

// Handler payloads differ per event; callers type their own handlers (see SocketEvents in contracts).
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- payload shape depends on the event name
type Handlers = Record<string, (payload: any) => void>;

export function useRealtime(room: string, handlers: Handlers) {
  useEffect(() => {
    let s: Socket | null = null;
    let cancelled = false;
    // Runtime config: nothing is baked into the build, so docker works without build-time env vars.
    fetch('/api/config')
      .then((r) => r.json())
      .then(({ realtimeUrl }: { realtimeUrl: string }) => {
        if (cancelled) return;
        s = io(realtimeUrl);
        s.on('connect', () => s?.emit('join', room)); // re-join after reconnects too
        Object.entries(handlers).forEach(([e, h]) => s!.on(e, h));
      })
      .catch(() => console.warn('Realtime unavailable'));
    return () => {
      cancelled = true;
      s?.disconnect();
    };
  }, [room]); // eslint-disable-line react-hooks/exhaustive-deps
}
