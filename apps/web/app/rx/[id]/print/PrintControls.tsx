'use client';
import { useEffect } from 'react';
import { Printer } from 'lucide-react';

/** `?autoprint=1` (the booth's rx:ready link) opens the print dialog once fonts and the QR have loaded. */
export function AutoPrint({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled) window.setTimeout(() => window.print(), 200);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return null;
}

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="rx-btn rx-btn-primary">
      <Printer aria-hidden className="size-4" /> Print
    </button>
  );
}
