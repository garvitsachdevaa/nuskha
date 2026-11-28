'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

/** One action on the access screen: revoke a grant, or allow / deny a request. */
export function AccessButton({ url, body, label, tone, errorLabel }: {
  url: string; body?: object; label: string; tone: 'danger' | 'primary' | 'plain'; errorLabel: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const style = {
    danger: 'border-2 border-red-700 text-red-700',
    primary: 'bg-teal-700 text-white',
    plain: 'border-2 border-neutral-300 text-neutral-700',
  }[tone];

  async function go() {
    setBusy(true);
    setError(false);
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    setBusy(false);
    if (r.ok) router.refresh();
    else setError(true);
  }
  return (
    <div className="flex flex-col gap-1">
      <button type="button" onClick={go} disabled={busy} className={`rounded-xl px-4 py-2.5 text-lg font-semibold disabled:opacity-50 ${style}`}>
        {label}
      </button>
      {error && <span role="alert" className="text-sm text-red-700">{errorLabel}</span>}
    </div>
  );
}
