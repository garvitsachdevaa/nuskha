// OWNER: Garvit. Gov metrics (GOV_ADMIN): headline tiles + consults per day. Aggregates only (R13).
import { govMetrics } from '@nuskha/domain';
import { ConsultsChart } from '@/components/gov/ConsultsChart';
import { requireGovPage } from '@/lib/gov';

export const dynamic = 'force-dynamic';

function Tile({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: 'bad' }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-neutral-200 bg-white p-4">
      <div className="text-sm text-neutral-600">{label}</div>
      <div className={`text-3xl font-bold ${tone === 'bad' ? 'text-red-700' : 'text-neutral-900'}`}>{value}</div>
      {note && <div className="text-xs text-neutral-500">{note}</div>}
    </div>
  );
}

const pct = (v: number | null) => (v === null ? '—' : `${v}%`);

export default async function MetricsPage() {
  await requireGovPage('GOV_ADMIN');
  const m = await govMetrics();

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold">Metrics</h1>
        <p className="text-sm text-neutral-600">Today means the Indian day (IST). Follow-up figures cover the last 7 days.</p>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Consults today" value={String(m.consultsToday)} />
        <Tile
          label="Median time to doctor"
          value={m.medianTimeToDoctorMinutes === null ? '—' : `${m.medianTimeToDoctorMinutes} min`}
          note="Case submitted → doctor opened it"
        />
        <Tile label="SLA breaches today" value={String(m.slaBreachesToday)} tone={m.slaBreachesToday ? 'bad' : undefined} />
        <Tile label="Emergencies today" value={String(m.emergenciesToday)} />
        <Tile
          label="Teach-back success"
          value={pct(m.teachBack.ratePct)}
          note={m.teachBack.calls ? `${m.teachBack.passed} of ${m.teachBack.calls} explanation calls` : 'No explanation calls yet'}
        />
        <Tile
          label="Reminders taken"
          value={pct(m.reminders.ratePct)}
          note={m.reminders.taken + m.reminders.missed ? `${m.reminders.taken} taken · ${m.reminders.missed} missed` : 'No reminders due yet'}
        />
        <Tile label="Doctors available" value={`${m.doctors.available} / ${m.doctors.verified}`} note="Available of verified" />
        <Tile label="Booths online" value={`${m.booths.online} / ${m.booths.total}`} />
      </section>

      <section className="rounded-xl border border-neutral-200 bg-white p-4">
        <ConsultsChart title="Consults per day, last 14 days" data={m.consultsPerDay} />
      </section>
    </div>
  );
}
