'use client';
// Key and database status for operators (/ops only). Never shown on public pages.
import { useEffect, useState } from 'react';
import { CircleCheck, Database, KeyRound } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SkeletonRows } from '@/components/shared/states';
import { StatusPill } from '@/components/shared/status';

type Status = { keys: { key: string; feature: string; set: boolean }[]; database: 'connected' | 'not connected' | 'not configured'; demoMode: boolean };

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
    <Card>
      <CardHeader>
        <CardTitle>System status</CardTitle>
      </CardHeader>
      <CardContent>
        {failed && <p className="text-secondary-foreground">Status unavailable.</p>}
        {!failed && !status && <SkeletonRows rows={3} />}
        {status && (
          <ul className="divide-y divide-border">
            <li className="flex flex-wrap items-center gap-3 py-2">
              <Database aria-hidden className="size-4 text-secondary-foreground" />
              <span className="font-medium">Database</span>
              <span className="ms-auto">
                <StatusPill tone={status.database === 'connected' ? 'success' : 'priority'}>{status.database}</StatusPill>
              </span>
            </li>
            {status.keys.map((k) => (
              <li key={k.key} className="flex flex-wrap items-center gap-3 py-2">
                <KeyRound aria-hidden className="size-4 text-secondary-foreground" />
                <span className="flex min-w-0 flex-col">
                  <span className="font-mono text-small">{k.key}</span>
                  <span className="text-small text-secondary-foreground">{k.feature}</span>
                </span>
                <span className="ms-auto">
                  {k.set ? (
                    <StatusPill tone="success" icon={CircleCheck}>
                      Set
                    </StatusPill>
                  ) : (
                    <StatusPill tone="priority" icon={KeyRound}>
                      Key not set
                    </StatusPill>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
