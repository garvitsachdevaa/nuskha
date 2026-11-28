'use client';
import { useEffect } from 'react';

/** `?autoprint=1` (the booth's rx:ready link) opens the print dialog once the page has rendered. */
export function AutoPrint({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    const t = window.setTimeout(() => window.print(), 400); // let fonts and the QR image settle
    return () => window.clearTimeout(t);
  }, [enabled]);
  return null;
}

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="rx-btn rx-btn-primary">
      🖨 Print
    </button>
  );
}
