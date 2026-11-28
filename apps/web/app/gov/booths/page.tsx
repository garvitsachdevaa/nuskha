// OWNER: Garvit. Booth monitor (GOV_ADMIN): map + today's activity.
import { boothRows } from '@nuskha/domain';
import { BoothMapLoader } from '@/components/gov/BoothMapLoader';
import { requireGovPage } from '@/lib/gov';

export const dynamic = 'force-dynamic';

const STATUS_STYLE: Record<string, string> = {
  ONLINE: 'bg-green-100 text-green-800',
  OFFLINE: 'bg-red-100 text-red-800',
  MAINTENANCE: 'bg-amber-100 text-amber-900',
};
const SITE: Record<string, string> = {
  AAM: 'Ayushman Arogya Mandir',
  JAN_AUSHADHI: 'Jan Aushadhi Kendra',
  ANGANWADI: 'Anganwadi',
  OTHER: 'Other',
};

export default async function BoothsPage() {
  await requireGovPage('GOV_ADMIN');
  const booths = await boothRows();
  const online = booths.filter((b) => b.status === 'ONLINE').length;

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold">Booths</h1>
        <p className="text-sm text-neutral-600">
          {online} of {booths.length} online · figures are for today (IST)
        </p>
      </header>

      <BoothMapLoader
        booths={booths.map(({ id, name, lat, lng, status, sessionsToday, emergenciesToday }) => ({
          id, name, lat, lng, status, sessionsToday, emergenciesToday,
        }))}
      />

      <div className="overflow-x-auto rounded-xl border border-neutral-200">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-3 py-2">Booth</th>
              <th className="px-3 py-2">Location</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2 text-right">Sessions today</th>
              <th className="px-3 py-2 text-right">Emergencies today</th>
              <th className="px-3 py-2 text-right">Avg wait for doctor (min)</th>
            </tr>
          </thead>
          <tbody>
            {booths.map((b) => (
              <tr key={b.id} className="border-t border-neutral-100">
                <td className="px-3 py-2">
                  <div className="font-medium">{b.name}</div>
                  <div className="text-xs text-neutral-500">{SITE[b.siteType] ?? b.siteType}</div>
                </td>
                <td className="px-3 py-2">{[b.block, b.district, b.state].filter(Boolean).join(', ')}</td>
                <td className="px-3 py-2">
                  <span className={`rounded-full px-2 py-0.5 ${STATUS_STYLE[b.status] ?? 'bg-neutral-100'}`}>{b.status}</span>
                </td>
                <td className="px-3 py-2 text-right">{b.sessionsToday}</td>
                <td className={`px-3 py-2 text-right ${b.emergenciesToday ? 'font-semibold text-red-700' : ''}`}>
                  {b.emergenciesToday}
                </td>
                <td className="px-3 py-2 text-right">{b.avgWaitMinutes ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
