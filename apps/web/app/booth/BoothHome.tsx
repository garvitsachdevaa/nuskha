'use client';
// Booth start screen (operator-facing, English): booth identity, one big Start, and readiness checks.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CircleCheck, Database, Mic, Play, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusPill } from '@/components/shared/status';
import { Wordmark } from '@/components/shared/Wordmark';
import { createSession, fetchStatus, hasSpeechKey, type BoothStatus } from '@/components/booth/api';

export function BoothHome({ boothName }: { boothName: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<BoothStatus | null | 'error'>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchStatus().then((r) => setStatus(r.ok ? r.data : 'error'));
  }, []);

  async function start() {
    setBusy(true);
    setError(null);
    const r = await createSession();
    if (!r.ok) {
      // Logged out meanwhile (e.g. the demo database was reseeded): log in again.
      if ('status' in r && r.status === 401) return router.push('/login?next=/booth');
      setBusy(false);
      return setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
    }
    window.location.href = `/booth/session/${r.data.id}`;
  }

  const s = status && status !== 'error' ? status : null;
  const voice = s ? hasSpeechKey(s) : false;

  return (
    <div data-density="kiosk" className="flex min-h-dvh flex-col bg-background">
      <header className="flex h-[72px] items-center border-b border-border bg-card px-6">
        <Link href="/" aria-label="Nuskha home" className="w-fit">
          <Wordmark subline="department" />
        </Link>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center gap-8 p-8 text-center">
        <div className="flex flex-col gap-2">
          <p className="text-title text-secondary-foreground">Health booth</p>
          <h1 className="text-display font-semibold">{boothName}</h1>
        </div>
        <Button size="kiosk" className="w-full max-w-xl" onClick={() => void start()} loading={busy}>
          <Play aria-hidden className="fill-current" />
          Start new patient
        </Button>
        <section className="flex w-full max-w-xl flex-col gap-3 rounded-xl border border-border bg-card p-5 text-start text-body">
          <h2 className="text-title font-semibold">Booth readiness</h2>
          {status === null ? (
            <p className="text-muted-foreground">Checking…</p>
          ) : status === 'error' ? (
            <StatusPill tone="priority" icon={TriangleAlert}>
              Status unavailable: check the network
            </StatusPill>
          ) : (
            <ul className="flex flex-col gap-2">
              <li className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2">
                  <Database aria-hidden className="size-5 text-secondary-foreground" /> Database
                </span>
                {s?.database === 'connected' ? (
                  <StatusPill tone="success" icon={CircleCheck}>
                    Connected
                  </StatusPill>
                ) : (
                  <StatusPill tone="emergency" icon={TriangleAlert}>
                    Not connected
                  </StatusPill>
                )}
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2">
                  <Mic aria-hidden className="size-5 text-secondary-foreground" /> Voice
                </span>
                {voice ? (
                  <StatusPill tone="success" icon={CircleCheck}>
                    Ready
                  </StatusPill>
                ) : (
                  <StatusPill tone="priority" icon={TriangleAlert}>
                    Key not set: operator types answers
                  </StatusPill>
                )}
              </li>
            </ul>
          )}
        </section>
        {error && <p className="text-body text-emergency">{error}</p>}
      </main>
    </div>
  );
}
