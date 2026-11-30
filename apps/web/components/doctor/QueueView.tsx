'use client';
// Doctor queue (spec §6.3): stat strip, then one dense table grouped Emergency → Priority → Routine.
// SLA is a countdown bar; access shows only when it is running low; unopened cases are bold.
// Realtime (case:new / case:sla_nudge / followup:danger) is primary; a 30 s poll is the fallback.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useRef, useState } from 'react';
import { BellRing, Clock, Inbox, Plus } from 'lucide-react';
import { ROOMS } from '@nuskha/contracts';
import { langMeta } from '@nuskha/i18n/lang-meta';
import { useRealtime } from '@/components/useRealtime';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toaster';
import { Countdown, useNow } from '@/components/shared/Countdown';
import { DataTable, type Column } from '@/components/shared/DataTable';
import { DemoDrawer } from '@/components/shared/DemoDrawer';
import { StatTile } from '@/components/shared/metrics';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { Callout, StatusPill, UrgencyPill } from '@/components/shared/status';
import { TranslationStatus } from '@/components/shared/translation';
import { fmtDuration } from '@/lib/fmt';
import { cn } from '@/lib/cn';
import type { QueueItem, Urgency } from './types';
import { getJson, isUnauthenticated, sendJson } from './api';
import { playAlert } from './alert';
import { usePolling } from './polling';
import { useDoctor } from './DoctorShell';
import { stripDemographics } from './queue-helpers';

const POLL_MS = 30_000;
const GROUPS: { urgency: Urgency; title: string }[] = [
  { urgency: 'EMERGENCY', title: 'Emergency' },
  { urgency: 'PRIORITY', title: 'Priority' },
  { urgency: 'ROUTINE', title: 'Routine' },
];


const STATUS_LABEL: Record<string, string> = {
  ASSIGNED: 'New',
  OPENED: 'Opened',
  IN_REVIEW: 'In review',
  RX_DRAFTED: 'Draft prescription',
  WAITING_PATIENT: 'Waiting for patient',
};

function DoctorRealtime({ doctorId, onNew, onNudge, onDanger }: { doctorId: string; onNew: () => void; onNudge: (caseId: string) => void; onDanger: (p: { caseId: string; patientFirstName?: string }) => void }) {
  useRealtime(ROOMS.doctor(doctorId), {
    'case:new': () => onNew(),
    'case:sla_nudge': (p: { caseId: string }) => onNudge(p.caseId),
    'followup:danger': (p: { caseId: string; patientFirstName?: string }) => onDanger(p),
  });
  return null;
}

export function QueueView() {
  const router = useRouter();
  const { me, demo } = useDoctor();
  const [items, setItems] = useState<QueueItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [serverNudges, setServerNudges] = useState<Set<string>>(new Set());
  const known = useRef<Set<string> | null>(null);
  const now = useNow(15_000);

  const load = useCallback(async () => {
    const q = await getJson<{ items: QueueItem[] }>('/api/doctor/queue');
    if (isUnauthenticated(q)) return router.replace('/login?next=/doctor');
    if (!q.ok) return setError('error' in q ? q.error : 'unknown error');
    setError(null);
    setItems(q.data.items);
    const ids = new Set(q.data.items.map((i) => i.caseId));
    if (known.current) {
      for (const i of q.data.items) {
        if (known.current.has(i.caseId)) continue;
        const loud = i.urgency === 'EMERGENCY';
        playAlert(loud);
        const text = `${loud ? 'EMERGENCY case' : 'New case'}: ${i.patient.firstName}, ${i.patient.age}`;
        const open = { label: 'Open', onClick: () => router.push(`/doctor/case/${i.caseId}`) };
        if (loud) toast.error(text, { description: stripDemographics(i.chiefComplaint), duration: Infinity, action: open });
        else toast(text, { description: stripDemographics(i.chiefComplaint), action: open });
      }
    }
    known.current = ids;
  }, [router]);

  usePolling(() => void load(), POLL_MS, [load]);

  const onNudge = useCallback(
    (caseId: string) => {
      playAlert(false);
      setServerNudges((prev) => new Set(prev).add(caseId));
      void load();
    },
    [load],
  );

  const list = useMemo(() => items ?? [], [items]);
  const nudges = list.filter((i) => {
    if (i.openedAt || !i.slaDueAt || !i.assignedAt) return false;
    if (serverNudges.has(i.caseId)) return true;
    const due = new Date(i.slaDueAt).getTime();
    const start = new Date(i.assignedAt).getTime();
    return now >= start + (due - start) / 2;
  });
  const overdue = list.filter((i) => !i.openedAt && i.slaDueAt && new Date(i.slaDueAt).getTime() < now).length;
  const waits = list.filter((i) => i.assignedAt).map((i) => now - new Date(i.assignedAt!).getTime());
  const avgWait = waits.length ? waits.reduce((a, b) => a + b, 0) / waits.length : 0;

  const columns: Column<QueueItem>[] = [
    { key: 'urgency', header: 'Urgency', cell: (i) => <UrgencyPill urgency={i.urgency} />, className: 'w-32' },
    {
      key: 'patient',
      header: 'Patient',
      primary: true,
      cell: (i) => (
        <span className={cn(!i.openedAt && 'font-semibold')}>
          {i.patient.firstName}, <bdi dir="ltr">{i.patient.age}</bdi> {i.patient.sex?.[0] ?? ''}
          {!i.openedAt && <span className="ms-2 inline-block size-2 rounded-full bg-primary align-middle" aria-label="Not opened" />}
        </span>
      ),
    },
    { key: 'complaint', header: 'Complaint', cell: (i) => <span className={cn('line-clamp-1', !i.openedAt && 'font-medium')}>{stripDemographics(i.chiefComplaint)}</span>, className: 'max-w-80' },
    { key: 'booth', header: 'Booth', cell: (i) => <span className="text-secondary-foreground">{i.boothName}</span> },
    {
      key: 'lang',
      header: 'Language',
      cell: (i) => (
        <span className="inline-flex items-center gap-2">
          {langMeta(i.patient.language).englishName}
          <TranslationStatus lang={i.patient.language} />
        </span>
      ),
    },
    { key: 'waiting', header: 'Waiting', align: 'end', cell: (i) => (i.assignedAt ? <span className="tabular-nums">{fmtDuration(now - new Date(i.assignedAt).getTime())}</span> : '—') },
    {
      key: 'sla',
      header: 'Response due',
      cell: (i) =>
        i.openedAt ? (
          <span className="text-small text-muted-foreground">Opened</span>
        ) : i.slaDueAt && i.assignedAt ? (
          <Countdown variant="bar" until={i.slaDueAt} totalMs={new Date(i.slaDueAt).getTime() - new Date(i.assignedAt).getTime()} label="Response due" />
        ) : (
          '—'
        ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (i) => (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <StatusPill tone={i.status === 'RX_DRAFTED' ? 'info' : 'neutral'}>{STATUS_LABEL[i.status] ?? i.status.replace(/_/g, ' ').toLowerCase()}</StatusPill>
          {i.accessExpiresAt && new Date(i.accessExpiresAt).getTime() - now < 2 * 3_600_000 && <Countdown until={i.accessExpiresAt} label="Access" />}
        </span>
      ),
    },
  ];

  return (
    <main className="mx-auto flex max-w-[1600px] flex-col gap-5 px-4 py-6 sm:px-6">
      {me && (
        <DoctorRealtime
          doctorId={me.id}
          onNew={() => void load()}
          onNudge={onNudge}
          onDanger={(p) => {
            playAlert(true);
            toast.error(`Follow-up call: ${p.patientFirstName ?? 'a patient'} reported a danger sign`, {
              description: 'They were told to call 108 now.',
              duration: Infinity,
              action: { label: 'Open case', onClick: () => router.push(`/doctor/case/${p.caseId}`) },
            });
          }}
        />
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-h2 font-semibold">Your queue</h1>
          <p className="text-small text-muted-foreground">
            {me ? `${me.specialties.join(', ')} · new cases appear automatically` : 'Loading…'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Waiting" value={list.length} />
        <StatTile label="Emergency" value={list.filter((i) => i.urgency === 'EMERGENCY').length} tone={list.some((i) => i.urgency === 'EMERGENCY') ? 'emergency' : 'neutral'} />
        <StatTile label="Overdue (not opened)" value={overdue} tone={overdue ? 'priority' : 'neutral'} />
        <StatTile label="Average wait" value={list.length ? fmtDuration(avgWait) : '—'} />
      </div>

      {nudges.map((i) => (
        <Callout
          key={i.caseId}
          tone="warning"
          icon={Clock}
          title={`${i.patient.firstName}'s case is not opened yet`}
          action={
            <Button asChild size="sm">
              <Link href={`/doctor/case/${i.caseId}`}>Open now</Link>
            </Button>
          }
        >
          It is reassigned to another doctor when the timer runs out: <Countdown variant="text" until={i.slaDueAt!} />.
        </Callout>
      ))}

      {error ? (
        <ErrorState body={`Could not load the queue (${error}).`} onRetry={() => void load()} />
      ) : items && items.length === 0 ? (
        <EmptyState icon={Inbox} title="No active cases" body="New cases appear here automatically, with a sound." />
      ) : (
        GROUPS.map((g) => {
          const rows = list.filter((i) => i.urgency === g.urgency);
          if (items && rows.length === 0) return null;
          return (
            <section key={g.urgency} className="flex flex-col gap-2">
              <h2 className="flex items-center gap-2 text-title font-semibold">
                {g.title}
                <span className="rounded-full bg-muted px-2 text-small tabular-nums text-secondary-foreground">{rows.length}</span>
              </h2>
              <DataTable<QueueItem>
                loading={!items}
                rows={rows}
                getKey={(i) => i.caseId}
                columns={columns}
                onRowClick={(i) => router.push(`/doctor/case/${i.caseId}`)}
                rowClassName={(i) => (i.urgency === 'EMERGENCY' ? 'bg-emergency-bg/60' : undefined)}
                caption={`${g.title} cases`}
              />
            </section>
          );
        })
      )}

      <DemoDrawer demo={demo} title="Demo: create a sample case">
        <p className="text-body text-secondary-foreground">Creates a case for Shubham, routed by the real assignment rules.</p>
        {(['ROUTINE', 'PRIORITY', 'EMERGENCY'] as const).map((u) => (
          <Button
            key={u}
            variant="secondary"
            onClick={async () => {
              await sendJson('/api/dev/demo-case', 'POST', { urgency: u });
              void load();
            }}
          >
            <Plus aria-hidden /> {u[0] + u.slice(1).toLowerCase()} case
          </Button>
        ))}
        <p className="flex items-center gap-2 text-small text-muted-foreground">
          <BellRing aria-hidden className="size-4" /> New cases play a sound and show a toast.
        </p>
      </DemoDrawer>
    </main>
  );
}
