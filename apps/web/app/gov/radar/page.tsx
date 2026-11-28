// OWNER: Garvit. Placeholder until step G8.
import { requireGovPage } from '@/lib/gov';

export const dynamic = 'force-dynamic';

export default async function RadarPage() {
  await requireGovPage('GOV_ADMIN', 'SURVEILLANCE_OFFICER');
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-2xl font-bold">Disease Radar</h1>
      <p className="text-neutral-600">Coming in step G8.</p>
    </div>
  );
}