'use client';
import { useEffect } from 'react';

/** Calls `fn` now and then every `ms` (fallback when realtime is down). */
export function usePolling(fn: () => void, ms: number, deps: unknown[]) {
  useEffect(() => {
    fn();
    const t = setInterval(fn, ms);
    return () => clearInterval(t);
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}
