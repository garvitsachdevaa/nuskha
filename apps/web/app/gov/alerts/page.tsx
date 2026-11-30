// OWNER: Garvit. Radar signals review: NEW → UNDER_REVIEW → CONFIRMED / DISMISSED. Never auto-published.
// Wording is "signal", never "outbreak": a person decides (with a written reason).
import Link from 'next/link';
import { Bell, MapPin } from 'lucide-react';
import { prisma } from '@nuskha/db';
import { RADAR_CLUSTER_LABELS, type RadarCluster } from '@nuskha/contracts';
import { allowedAlertTransitions } from '@nuskha/domain';
import { AlertActions } from '@/components/gov/AlertActions';
import { GovPageHeader } from '@/components/gov/GovShell';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/shared/states';
import { StatusPill, type Tone } from '@/components/shared/status';
import { Stepper } from '@/components/shared/Stepper';
import { fmtDateTime, fmtRel } from '@/lib/fmt';
import { requireGovPage } from '@/lib/gov';
import { cn } from '@/lib/cn';

export const dynamic = 'force-dynamic';

const STATUS: Record<string, { text: string; tone: Tone; step: number }> = {
  NEW: { text: 'New', tone: 'emergency', step: 0 },
  UNDER_REVIEW: { text: 'Under review', tone: 'priority', step: 1 },
  CONFIRMED: { text: 'Confirmed', tone: 'emergency', step: 2 },
  DISMISSED: { text: 'Dismissed', tone: 'neutral', step: 2 },
};

export default async function AlertsPage({ searchParams }: PageProps<'/gov/alerts'>) {
  await requireGovPage('GOV_ADMIN', 'SURVEILLANCE_OFFICER');
  const view = (await searchParams).view === 'closed' ? 'closed' : 'open';
  const all = await prisma.radarAlert.findMany({ orderBy: { createdAt: 'desc' }, take: 200 });
  const isOpen = (s: string) => s === 'NEW' || s === 'UNDER_REVIEW';
  const alerts = all.filter((a) => (view === 'open' ? isOpen(a.status) : !isOpen(a.status)));
  const openCount = all.filter((a) => isOpen(a.status)).length;
  const reviewerIds = [...new Set(alerts.map((a) => a.reviewedBy).filter((x): x is string => !!x))];
  const reviewers = new Map((await prisma.user.findMany({ where: { id: { in: reviewerIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const now = new Date();

  return (
    <>
      <GovPageHeader title="Signals" subtitle="Unusual increases found by the radar. A surveillance officer verifies each one; nothing is published automatically." />
      <nav className="mb-4 flex gap-1 border-b border-border" aria-label="Signal status">
        {(
          [
            ['open', `Open (${openCount})`],
            ['closed', `Closed (${all.length - openCount})`],
          ] as const
        ).map(([v, l]) => (
          <Link
            key={v}
            href={v === 'open' ? '/gov/alerts' : '/gov/alerts?view=closed'}
            aria-current={view === v ? 'page' : undefined}
            className={cn('-mb-px border-b-2 px-3 py-2', view === v ? 'border-primary font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground')}
          >
            {l}
          </Link>
        ))}
      </nav>

      {alerts.length === 0 ? (
        <EmptyState icon={Bell} title={view === 'open' ? 'No open signals' : 'No closed signals yet'} body="The radar checks for unusual increases every 5 minutes and as each case arrives." />
      ) : (
        <ul className="flex flex-col gap-4">
          {alerts.map((a) => {
            const s = STATUS[a.status] ?? { text: a.status, tone: 'neutral' as Tone, step: 0 };
            return (
              <li key={a.id}>
                <Card className={cn(a.status === 'NEW' && 'border-emergency-border')}>
                  <CardContent className="flex flex-col gap-4 pt-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-h3 font-semibold">
                          {RADAR_CLUSTER_LABELS[a.cluster as RadarCluster] ?? a.cluster} · {a.areaCode}, {a.district}
                        </h2>
                        <p className="text-small text-secondary-foreground">
                          Raised {fmtDateTime(a.createdAt)} IST ({fmtRel(a.createdAt, now)}) · window {a.windowDays} days
                        </p>
                      </div>
                      <StatusPill tone={s.tone} icon={Bell}>
                        {s.text}
                      </StatusPill>
                    </div>

                    <dl className="grid grid-cols-3 gap-3 sm:max-w-xl">
                      <Num label="Observed" value={a.observed} strong />
                      <Num label="Usual" value={a.baseline} />
                      <Num label="Ratio" value={`${a.ratio}×`} strong />
                    </dl>

                    <Stepper
                      steps={[{ label: 'New' }, { label: 'Under review' }, { label: a.status === 'DISMISSED' ? 'Dismissed' : 'Confirmed / dismissed' }]}
                      current={s.step}
                    />

                    {a.notes && (
                      <div className="rounded-md border border-border bg-muted/50 p-3">
                        <p className="mb-1 text-caption font-semibold text-secondary-foreground">Notes and decisions</p>
                        <pre className="whitespace-pre-wrap font-sans text-small">{a.notes}</pre>
                        {a.reviewedBy && <p className="mt-1 text-caption text-muted-foreground">Last action by {reviewers.get(a.reviewedBy) ?? 'an officer'}</p>}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3">
                      <Link href={`/gov/radar?cluster=${a.cluster}`} className="inline-flex items-center gap-1 text-small font-medium text-link hover:underline">
                        <MapPin aria-hidden className="size-4" /> View on map
                      </Link>
                      <AlertActions alertId={a.id} next={allowedAlertTransitions(a.status)} title={`${RADAR_CLUSTER_LABELS[a.cluster as RadarCluster] ?? a.cluster}, ${a.areaCode}`} />
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function Num({ label, value, strong }: { label: string; value: number | string; strong?: boolean }) {
  return (
    <div className="rounded-md border border-border p-3">
      <dt className="text-small text-secondary-foreground">{label}</dt>
      <dd className={cn('text-h2 font-semibold tabular-nums', strong && 'text-emergency')}>{value}</dd>
    </div>
  );
}
