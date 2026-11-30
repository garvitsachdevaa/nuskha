// OWNER: Garvit. Booth monitor (GOV_ADMIN): map + today's activity (IST).
import { boothRows } from '@nuskha/domain';
import { BoothMapLoader } from '@/components/gov/BoothMapLoader';
import { BoothsTable } from '@/components/gov/BoothsTable';
import { GovPageHeader } from '@/components/gov/GovShell';
import { Card, CardContent } from '@/components/ui/card';
import { fmtTime } from '@/lib/fmt';
import { requireGovPage } from '@/lib/gov';

export const dynamic = 'force-dynamic';

export default async function BoothsPage() {
  await requireGovPage('GOV_ADMIN');
  const booths = await boothRows();
  const online = booths.filter((b) => b.status === 'ONLINE').length;

  return (
    <>
      <GovPageHeader title="Booths" subtitle={`${online} of ${booths.length} online · figures are for today (IST), as of ${fmtTime(new Date())}`} />
      <Card className="mb-6 overflow-hidden">
        <BoothMapLoader booths={booths.map(({ id, name, lat, lng, status, sessionsToday, emergenciesToday }) => ({ id, name, lat, lng, status, sessionsToday, emergenciesToday }))} />
        <CardContent className="flex flex-wrap gap-4 border-t border-border pt-3 text-small">
          {(
            [
              ['ONLINE', '#067647', 'Online'],
              ['MAINTENANCE', '#b54708', 'Maintenance'],
              ['OFFLINE', '#b42318', 'Offline'],
            ] as const
          ).map(([k, c, l]) => (
            <span key={k} className="inline-flex items-center gap-2">
              <span aria-hidden className="size-3 rounded-full border border-ink-900" style={{ background: c }} />
              {l}
            </span>
          ))}
        </CardContent>
      </Card>
      <BoothsTable rows={booths} />
    </>
  );
}
