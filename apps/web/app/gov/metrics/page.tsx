// OWNER: Garvit. Gov metrics (GOV_ADMIN): grouped tiles + consults per day. Aggregates only (R13).
import { govMetrics } from '@nuskha/domain';
import { ConsultsChart } from '@/components/gov/ConsultsChart';
import { GovPageHeader } from '@/components/gov/GovShell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatTile } from '@/components/shared/metrics';
import { fmtTime } from '@/lib/fmt';
import { requireGovPage } from '@/lib/gov';

export const dynamic = 'force-dynamic';

const pct = (v: number | null) => (v === null ? '—' : `${v}%`);

export default async function MetricsPage() {
  await requireGovPage('GOV_ADMIN');
  const m = await govMetrics();
  const asOf = new Date();

  return (
    <>
      <GovPageHeader title="Metrics" subtitle={`"Today" is the Indian day (IST). Follow-up figures cover the last 7 days. As of ${fmtTime(asOf)} IST.`} />

      <Group title="Access" source="Booth sessions and case log">
        <StatTile label="Consults today" value={m.consultsToday} />
        <StatTile label="Booths online" value={`${m.booths.online} / ${m.booths.total}`} tone={m.booths.online < m.booths.total ? 'priority' : 'neutral'} />
        <StatTile label="Doctors available" value={`${m.doctors.available} / ${m.doctors.verified}`} source="Available of verified" />
        <StatTile label="Emergencies today" value={m.emergenciesToday} />
      </Group>
      <Group title="Quality" source="Case log">
        <StatTile label="Median time to doctor" value={m.medianTimeToDoctorMinutes === null ? '—' : `${m.medianTimeToDoctorMinutes} min`} source="Case submitted → doctor opened it" />
        <StatTile label="Missed response deadlines today" value={m.slaBreachesToday} tone={m.slaBreachesToday ? 'priority' : 'neutral'} />
      </Group>
      <Group title="Follow-up" source="Phone call log, last 7 days">
        <StatTile
          label="Teach-back success"
          value={pct(m.teachBack.ratePct)}
          source={m.teachBack.calls ? `${m.teachBack.passed} of ${m.teachBack.calls} explanation calls` : 'No explanation calls yet'}
        />
        <StatTile
          label="Reminders taken"
          value={pct(m.reminders.ratePct)}
          source={m.reminders.taken + m.reminders.missed ? `${m.reminders.taken} taken · ${m.reminders.missed} missed` : 'No reminders due yet'}
        />
      </Group>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Consults per day</CardTitle>
        </CardHeader>
        <CardContent>
          <ConsultsChart title="Consults per day, last 14 days" data={m.consultsPerDay} />
        </CardContent>
      </Card>
    </>
  );
}

function Group({ title, source, children }: { title: string; source: string; children: React.ReactNode }) {
  return (
    <section className="mb-6 flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-title font-semibold">{title}</h2>
        <span className="text-caption text-muted-foreground">Source: {source}</span>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{children}</div>
    </section>
  );
}
