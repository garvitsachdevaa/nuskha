'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createSession, fetchStatus, hasSpeechKey, type BoothStatus } from '@/components/booth/api';
import { BigButton } from '@/components/booth/ui';

export function BoothHome() {
  const [status, setStatus] = useState<BoothStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchStatus().then((r) => r.ok && setStatus(r.data));
  }, []);

  async function start() {
    setBusy(true);
    setError(null);
    const r = await createSession();
    setBusy(false);
    if (!r.ok) {
      setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
      return;
    }
    window.location.href = `/booth/session/${r.data.id}`;
  }

  const speechReady = status ? hasSpeechKey(status) : false;

  return (
    <main className="mx-auto flex min-h-[80vh] w-full max-w-3xl flex-col items-center justify-center gap-10 p-10 text-center">
      <h1 className="text-5xl font-extrabold">Nuskha Booth</h1>
      <BigButton onClick={start} disabled={busy} variant="primary" className="w-full max-w-xl">
        {busy ? 'Starting…' : '🧑‍⚕️ Start new patient'}
      </BigButton>

      {status ? (
        <section className="w-full max-w-xl space-y-2 rounded-2xl border border-neutral-200 bg-white p-6 text-left">
          <h2 className="font-semibold">Booth status</h2>
          <p>
            Database:{' '}
            <span
              className={
                status.database === 'connected' ? 'text-emerald-600' : 'text-red-600'
              }
            >
              {status.database}
            </span>
          </p>
          <p>
            Voice:{' '}
            <span className={speechReady ? 'text-emerald-600' : 'text-amber-600'}>
              {speechReady ? 'ready' : 'key not set — operator typing mode'}
            </span>
          </p>
        </section>
      ) : null}

      {error ? <p className="text-red-600">{error}</p> : null}
      <Link href="/" className="text-sm text-neutral-500 underline">← Home</Link>
    </main>
  );
}
