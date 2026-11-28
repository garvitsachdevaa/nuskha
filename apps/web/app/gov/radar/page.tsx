// OWNER: Garvit. Disease radar (GOV_ADMIN, SURVEILLANCE_OFFICER): anonymised, aggregated (R13).
import { RadarView } from '@/components/gov/RadarView';
import { requireGovPage } from '@/lib/gov';

export const dynamic = 'force-dynamic';

export default async function RadarPage() {
  await requireGovPage('GOV_ADMIN', 'SURVEILLANCE_OFFICER');
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold">Disease Radar</h1>
        <p className="text-sm text-neutral-600">
          Symptom clusters reported at booths, by area. Alerts need officer review before any action.
        </p>
      </header>
      <RadarView />
    </div>
  );
}
