'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchJson } from '@/lib/fetchJson';

const LABEL: Record<string, string> = {
  UNDER_REVIEW: 'Start review',
  CONFIRMED: 'Confirm outbreak',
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (next.length === 0) return null;

  async function change(status: string) {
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
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Notes (field visit, lab results, decision…)"
        rows={2}
        className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
      />
      <div className="flex flex-wrap gap-2">
        {next.map((s) => (
          <button key={s} type="button" disabled={busy} onClick={() => change(s)}
            className={`rounded-md px-3 py-1.5 text-sm disabled:opacity-50 ${STYLE[s] ?? ''}`}>
            {LABEL[s] ?? s}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
