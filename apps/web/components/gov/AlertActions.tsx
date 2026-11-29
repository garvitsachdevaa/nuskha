'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchJson } from '@/lib/fetchJson';

const LABEL: Record<string, string> = {
  UNDER_REVIEW: 'Start review',
  CONFIRMED: 'Confirm signal',
  DISMISSED: 'Dismiss',
};
const STYLE: Record<string, string> = {
  UNDER_REVIEW: 'bg-neutral-900 text-white',
  CONFIRMED: 'bg-red-700 text-white',
  DISMISSED: 'border border-neutral-300 text-neutral-700',
};

export function AlertActions({ alertId, next }: { alertId: string; next: string[] }) {
  const router = useRouter();
  const [notes, setNotes] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (next.length === 0) return null;
  const needsReason = (s: string) => s === 'CONFIRMED' || s === 'DISMISSED';

  async function change(status: string) {
    // A public-health decision: written reason + a second tap (Phase 4 swaps this for ConfirmDialog).
    if (needsReason(status) && !notes.trim()) {
      setError('Write a reason first. It is saved with the decision.');
      return;
    }
    if (needsReason(status) && pending !== status) {
      setError(null);
      setPending(status);
      return;
    }
    setPending(null);
    setBusy(true);
    setError(null);
    const r = await fetchJson(`/api/gov/alerts/${alertId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status, ...(notes.trim() ? { notes } : {}) }),
    });
    setBusy(false);
    if (r.ok) {
      setNotes('');
      router.refresh();
    } else setError('Could not update the alert. Refresh and try again.');
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="text-sm font-medium" htmlFor={`notes-${alertId}`}>
        Reason (required to confirm or dismiss)
      </label>
      <textarea
        id={`notes-${alertId}`}
        value={notes}
        onChange={(e) => { setNotes(e.target.value); setPending(null); }}
        placeholder="Field visit, lab results, decision…"
        rows={2}
        className="w-full rounded-md border border-neutral-400 px-3 py-2 text-sm"
      />
      <div className="flex flex-wrap gap-2">
        {next.map((s) => (
          <button key={s} type="button" disabled={busy} onClick={() => change(s)}
            className={`rounded-md px-3 py-1.5 text-sm disabled:opacity-50 ${STYLE[s] ?? ''}`}>
            {pending === s ? `Tap again to ${(LABEL[s] ?? s).toLowerCase()}` : LABEL[s] ?? s}
          </button>
        ))}
      </div>
      <p className="text-xs text-neutral-600">No patient-level data is available or shared (R13).</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
