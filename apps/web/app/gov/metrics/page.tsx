// OWNER: Garvit. Placeholder until step G10.
import { requireGovPage } from '@/lib/gov';

export const dynamic = 'force-dynamic';

export default async function MetricsPage() {
  await requireGovPage('GOV_ADMIN');
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-2xl font-bold">Metrics</h1>
      <p className="text-neutral-600">Coming in step G10.</p>
    </div>
  );
}