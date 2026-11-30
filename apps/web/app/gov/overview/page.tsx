// OWNER: Garvit. Admin landing page: is the service healthy right now, and what needs attention?
// Aggregates only (R13). Every number says where it comes from and when.
import Link from 'next/link';
import { ArrowRight, BadgeCheck, Bell, Building2, Clock } from 'lucide-react';
import { prisma } from '@nuskha/db';
import { RADAR_CLUSTER_LABELS, type RadarCluster } from '@nuskha/contracts';
import { boothRows, doctorRows, govMetrics } from '@nuskha/domain';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { GovPageHeader } from '@/components/gov/GovShell';
import { StatTile } from '@/components/shared/metrics';
import { EmptyState } from '@/components/shared/states';
import { StatusPill } from '@/components/shared/status';
import { fmtDateTime, fmtTime } from '@/lib/fmt';
import { requireGovPage } from '@/lib/gov';

export const dynamic = 'force-dynamic';

export default async function OverviewPage() {
  await requireGovPage('GOV_ADMIN');
  const now = new Date();
  const [m, doctors, booths, signals] = await Promise.all([
    govMetrics(),
    doctorRows(),
    boothRows(),
    prisma.radarAlert.findMany({ where: { status: { in: ['NEW', 'UNDER_REVIEW'] } }, orderBy: { createdAt: 'desc' }, take: 5 }),
  ]);
  const pending = doctors.filter((d) => !d.verified);
  const offline = booths.filter((b) => b.status !== 'ONLINE');
  const asOf = `as of ${fmtTime(now)} IST`;

  type Item = { key: string; icon: typeof Bell; tone: 'emergency' | 'priority' | 'info'; title: string; detail: string; href: string };
  const attention: Item[] = [
    ...signals.map((s) => ({
      key: `s-${s.id}`,
      icon: Bell,
      tone: 'emergency' as const,
      title: `Signal: ${RADAR_CLUSTER_LABELS[s.cluster as RadarCluster] ?? s.cluster}, ${s.areaCode}`,
      detail: `${s.observed} cases vs usual ${s.baseline} (${s.ratio}×) · raised ${fmtDateTime(s.createdAt)} IST`,
      href: '/gov/alerts',
    })),
    ...offline.map((b) => ({ key: `b-${b.id}`, icon: Building2, tone: 'priority' as const, title: `${b.name} is ${b.status.toLowerCase()}`, detail: `${b.district}, ${b.state}`, href: '/gov/booths' })),
    ...pending.map((d) => ({ key: `d-${d.id}`, icon: BadgeCheck, tone: 'info' as const, title: `${d.name} awaits verification`, detail: `${d.qualification} · Reg. ${d.registrationNumber}`, href: '/gov/doctors' })),
    ...(m.slaBreachesToday ? [{ key: 'sla', icon: Clock, tone: 'priority' as const, title: `${m.slaBreachesToday} response deadline(s) missed today`, detail: 'Cases reassigned after the doctor did not open them in time', href: '/gov/doctors' }] : []),
  ];

  return (
    <>
      <GovPageHeader title="Overview" subtitle={`Service status for the Telangana pilot · ${asOf}`} />
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4 [&>*]:min-w-0">
        <StatTile label="Booths online" value={`${m.booths.online} / ${m.booths.total}`} tone={m.booths.online < m.booths.total ? 'priority' : 'success'} source="Booth status" href="/gov/booths" />
        <StatTile label="Doctors available" value={`${m.doctors.available} / ${m.doctors.verified}`} source="Verified doctors" href="/gov/doctors" />
        <StatTile label="Open signals" value={signals.length} tone={signals.length ? 'emergency' : 'neutral'} source="Disease radar" href="/gov/alerts" />
        <StatTile label="Missed response deadlines today" value={m.slaBreachesToday} tone={m.slaBreachesToday ? 'priority' : 'neutral'} source="Case log" />
      </section>

      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <Card className="min-w-0 xl:col-span-2">
          <CardHeader>
            <CardTitle>Needs attention</CardTitle>
          </CardHeader>
          <CardContent>
            {attention.length === 0 ? (
              <EmptyState icon={BadgeCheck} title="Nothing needs attention" body="All booths are online, no open signals and no pending verifications." />
            ) : (
              <ul className="divide-y divide-border">
                {attention.map((a) => (
                  <li key={a.key}>
                    <Link href={a.href} className="flex items-center gap-3 py-3 hover:bg-muted/60">
                      <StatusPill tone={a.tone} icon={a.icon}>
                        {a.tone === 'emergency' ? 'Signal' : a.tone === 'priority' ? 'Check' : 'To do'}
                      </StatusPill>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-medium">{a.title}</span>
                        <span className="truncate text-small text-muted-foreground">{a.detail}</span>
                      </span>
                      <ArrowRight aria-hidden className="size-4 text-muted-foreground rtl:rotate-180" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Today</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            <Mini label="Consults" value={m.consultsToday} />
            <Mini label="Emergencies" value={m.emergenciesToday} />
            <Mini label="Median time to doctor" value={m.medianTimeToDoctorMinutes === null ? '—' : `${m.medianTimeToDoctorMinutes} min`} />
            <Mini label="Reminders taken" value={m.reminders.ratePct === null ? '—' : `${m.reminders.ratePct}%`} />
            <p className="col-span-2 text-caption text-muted-foreground">Case and call logs · {asOf}</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Mini({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md border border-border p-3">
      <div className="text-small text-secondary-foreground">{label}</div>
      <div className="text-h3 font-semibold tabular-nums">{value}</div>
    </div>
  );
}
