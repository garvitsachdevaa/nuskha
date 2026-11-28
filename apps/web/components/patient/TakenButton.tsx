'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function TakenButton({ reminderId, label, errorLabel }: { reminderId: string; label: string; errorLabel: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function mark() {
    setBusy(true);
    setError(false);
    const r = await fetch(`/api/patient/reminders/${reminderId}/taken`, { method: 'POST' });
    setBusy(false);
    if (r.ok) router.refresh();
    else setError(true);
  }
  return (
    <div className="flex flex-col items-stretch gap-1">
      <button type="button" onClick={mark} disabled={busy}
        className="rounded-xl bg-teal-700 px-5 py-3 text-lg font-semibold text-white disabled:opacity-50">
        ✓ {label}
      </button>
      {error && <span role="alert" className="text-sm text-red-700">{errorLabel}</span>}
    </div>
  );
}
