'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';
import type { DoctorMe, QueueItem, Urgency } from './types';
import { ROOMS } from '@nuskha/contracts';
import { useRealtime } from '@/components/useRealtime';
import { Countdown, UrgencyBadge, playAlert, useNow, usePolling } from './ui';
import { getJson, isUnauthenticated, logout, sendJson } from './api';

type Toast = { id: string; caseId: string; text: string; loud: boolean };

// Realtime (case:new / case:sla_nudge) is the primary signal; this poll is a fallback if the worker is down.
const POLL_MS = 30_000;

/** Joins the doctor's realtime room once their id is known (useRealtime needs a stable room). */
type DangerAlert = { caseId: string; patientFirstName?: string };

function DoctorRealtime({
  doctorId,
  onNew,
  onNudge,
  onDanger,
}: {
  doctorId: string;
  onNew: () => void;
  onNudge: (caseId: string) => void;
  onDanger: (p: DangerAlert) => void;
}) {
  useRealtime(ROOMS.doctor(doctorId), {
    'case:new': () => onNew(),
    'case:sla_nudge': (p: { caseId: string }) => onNudge(p.caseId),
    // A7: a follow-up check-in found a danger sign (patient told to call 108). Event pending in contracts (Garvit).
    'followup:danger': (p: DangerAlert) => onDanger(p),
  });
  return null;
}

export function QueueView() {
  const router = useRouter();
  const [me, setMe] = useState<DoctorMe | null>(null);
  const [items, setItems] = useState<QueueItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [savingAvail, setSavingAvail] = useState(false);
  const [serverNudges, setServerNudges] = useState<Set<string>>(new Set());
  const known = useRef<Set<string> | null>(null);
  const now = useNow(1000);

  const pushToast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = `${t.caseId}-${Date.now()}`;
    setToasts((prev) => [...prev, { ...t, id }]);
    if (!t.loud) setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), 6000);
  }, []);

  const load = useCallback(async () => {
    const [q, m] = await Promise.all([getJson<{ items: QueueItem[] }>('/api/doctor/queue'), getJson<DoctorMe>('/api/doctor/me')]);
    if (isUnauthenticated(q)) {
      router.replace('/login?next=/doctor');
      return;
    }
    if (m.ok) setMe(m.data);
    if (!q.ok) {
      setError('error' in q ? `Could not load the queue (${q.error})` : 'Could not load the queue');
      return;
    }
    setError(null);
    setItems(q.data.items);

    // Alert on cases that weren't in the previous load (not on first load). Triggered by case:new or the poll.
    const ids = new Set(q.data.items.map((i) => i.caseId));
    if (known.current) {
      for (const i of q.data.items) {
        if (!known.current.has(i.caseId)) {
          const loud = i.urgency === 'EMERGENCY';
          playAlert(loud);
          pushToast({
            caseId: i.caseId,
            loud,
            text: `${loud ? '🚨 EMERGENCY case' : 'New case'}: ${i.patient.firstName}, ${i.patient.age} · ${i.chiefComplaint}`,
          });
        }
      }
    }
    known.current = ids;
  }, [pushToast, router]);

  usePolling(() => void load(), POLL_MS, [load]);

  const onNudge = useCallback(
    (caseId: string) => {
      playAlert(false);
      setServerNudges((prev) => new Set(prev).add(caseId));
      void load();
    },
    [load],
  );

  const toggleAvailable = async () => {
    if (!me) return;
    setSavingAvail(true);
    const r = await sendJson<{ available: boolean; maxQueue: number }>('/api/doctor/me/availability', 'PATCH', {
      available: !me.available,
    });
    if (r.ok) setMe({ ...me, ...r.data });
    setSavingAvail(false);
  };

  const createDemoCase = async (urgency: Urgency) => {
    await sendJson('/api/dev/demo-case', 'POST', { urgency });
    void load();
  };

  // Unopened cases the server nudged (case:sla_nudge) or that are past half their SLA window.
  const nudges = (items ?? []).filter((i) => {
    if (i.openedAt || !i.slaDueAt || !i.assignedAt) return false;
    if (serverNudges.has(i.caseId)) return true;
    const due = new Date(i.slaDueAt).getTime();
    const start = new Date(i.assignedAt).getTime();
    return now >= start + (due - start) / 2;
  });

  return (
    <div className="min-h-screen bg-gray-50">
      {me && (
        <DoctorRealtime
          doctorId={me.id}
          onNew={() => void load()}
          onNudge={onNudge}
          onDanger={(p) => {
            playAlert(true);
            pushToast({
              caseId: p.caseId,
              loud: true,
              text: `🚨 Follow-up call: ${p.patientFirstName ?? 'a patient'} reported a danger sign and was told to call 108 now.`,
            });
          }}
        />
      )}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-white px-4 py-3">
        <div>
          <h1 className="text-xl font-bold">Nuskha · Doctor queue</h1>
          {me && (
            <p className="text-sm text-gray-600">
              {me.name} · {me.specialties.join(', ')} {me.onCall && <span className="font-semibold text-red-700">· on call</span>}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {me && (
            <button
              onClick={toggleAvailable}
              disabled={savingAvail}
              className={`rounded-full px-3 py-1 text-sm font-semibold ${
                me.available ? 'bg-green-600 text-white' : 'bg-gray-300 text-gray-800'
              }`}
              title="Going unavailable stops new cases; your current cases stay with you."
            >
              {me.available ? '● Available' : '○ Unavailable'}
            </button>
          )}
          <Link href="/doctor/profile" className="text-sm text-gray-600 hover:underline">
            Profile
          </Link>
          <button onClick={() => void logout().then(() => router.replace('/login'))} className="text-sm text-gray-600 hover:underline">
            Log out
          </button>
        </div>
      </header>

      <div className="fixed right-4 top-4 z-50 flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="alert"
            className={`rounded-lg p-3 shadow-lg ${t.loud ? 'animate-pulse bg-red-600 text-white' : 'bg-white text-gray-900 border'}`}
          >
            <div className="flex items-start justify-between gap-2">
              <Link href={`/doctor/case/${t.caseId}`} className="font-semibold underline-offset-2 hover:underline">
                {t.text}
              </Link>
              <button aria-label="Dismiss" onClick={() => setToasts((p) => p.filter((x) => x.id !== t.id))}>
                ✕
              </button>
            </div>
          </div>
        ))}
      </div>

      <main className="mx-auto max-w-4xl p-4">

        {nudges.map((i) => (
          <div key={i.caseId} className="mb-3 rounded-lg border border-amber-400 bg-amber-50 p-3 text-amber-900">
            ⏰ {i.patient.firstName}&apos;s case hasn&apos;t been opened yet:{' '}
            <Countdown label="reassigned in" until={i.slaDueAt} now={now} />.{' '}
            <Link href={`/doctor/case/${i.caseId}`} className="font-semibold underline">
              Open now
            </Link>
          </div>
        ))}

        {error && <p className="mb-3 rounded border border-red-300 bg-red-50 p-3 text-red-800">{error}</p>}

        {items && items.length === 0 && (
          <p className="rounded-lg border bg-white p-6 text-center text-gray-600">No active cases. New cases appear here automatically.</p>
        )}

        <ul className="flex flex-col gap-3">
          {(items ?? []).map((i) => (
            <li key={i.caseId}>
              <Link
                href={`/doctor/case/${i.caseId}`}
                className={`block rounded-lg border bg-white p-4 shadow-sm transition hover:shadow ${
                  i.urgency === 'EMERGENCY' ? 'border-red-500 ring-2 ring-red-200' : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UrgencyBadge urgency={i.urgency} />
                    <span className="font-semibold">
                      {i.patient.firstName}, {i.patient.age}
                    </span>
                    <span className="text-sm text-gray-500">· {i.boothName}</span>
                    {!i.openedAt && <span className="rounded bg-blue-100 px-1.5 text-xs text-blue-800">new</span>}
                  </div>
                  <div className="flex gap-3">
                    <Countdown label="SLA" until={i.openedAt ? null : i.slaDueAt} now={now} warnBelowMs={5 * 60_000} />
                    <Countdown label="Access" until={i.accessExpiresAt} now={now} warnBelowMs={60 * 60_000} />
                  </div>
                </div>
                <p className="mt-2 text-gray-800">{i.chiefComplaint}</p>
                <p className="mt-1 text-xs text-gray-500">
                  {i.specialtyRequired} · {i.status.replace('_', ' ').toLowerCase()}
                </p>
              </Link>
            </li>
          ))}
        </ul>

        {me && (
          <div className="mt-8 flex flex-wrap items-center gap-2 border-t pt-4 text-sm text-gray-600">
            <span className="rounded bg-yellow-100 px-1.5 py-0.5 text-xs font-semibold text-yellow-900">DEMO</span>
            Create a sample case for Shubham (routed by the real assignment rules):
            {(['ROUTINE', 'PRIORITY', 'EMERGENCY'] as const).map((u) => (
              <button key={u} onClick={() => createDemoCase(u)} className="rounded border bg-white px-2 py-1 hover:bg-gray-100">
                + {u.toLowerCase()}
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
