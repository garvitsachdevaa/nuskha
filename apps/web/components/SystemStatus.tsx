'use client';
import { useEffect, useState } from 'react';

type Status = {
  keys: { key: string; feature: string; set: boolean }[];
  database: 'connected' | 'not connected' | 'not configured';
  demoMode: boolean;
};

export function SystemStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch('/api/status', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((s: Status) => setStatus(s))
      .catch(() => setFailed(true));
  }, []);

  return (
    <section className="rounded-xl border border-neutral-200 p-5">
      <h2 className="mb-3 text-lg font-semibold">System status</h2>
      {failed && <p className="text-neutral-500">Status unavailable.</p>}
      {!failed && !status && <p className="text-neutral-500">Checking…</p>}
      {status && (
        <ul className="flex flex-col gap-2">
          <li className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm">Database</span>
            <span
              className={`rounded-full px-2 py-0.5 text-sm ${
                status.database === 'connected'
                  ? 'bg-green-100 text-green-800'
                  : 'bg-neutral-100 text-neutral-700'
              }`}
            >
              {status.database}
            </span>
          </li>
          {status.keys.map((k) => (
            <li key={k.key} className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm">{k.key}</span>
              {k.set ? (
                <span className="rounded-full bg-green-100 px-2 py-0.5 text-sm text-green-800">✅ set</span>
              ) : (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-sm text-amber-900">
                  🔑 key not set
                </span>
              )}
              <span className="text-sm text-neutral-500">{k.feature}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
