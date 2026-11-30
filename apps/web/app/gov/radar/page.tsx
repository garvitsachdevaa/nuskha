// OWNER: Garvit. Disease radar (GOV_ADMIN, SURVEILLANCE_OFFICER): anonymised, aggregated (R13).
import { Suspense } from 'react';
import { GovPageHeader } from '@/components/gov/GovShell';
import { RadarView } from '@/components/gov/RadarView';
import { Skeleton } from '@/components/ui/controls';
import { requireGovPage } from '@/lib/gov';

export const dynamic = 'force-dynamic';

export default async function RadarPage() {
  await requireGovPage('GOV_ADMIN', 'SURVEILLANCE_OFFICER');
  return (
    <>
      <GovPageHeader title="Disease radar" subtitle="Symptom clusters reported at booths, by area. Signals need officer review before any action." />
      <Suspense fallback={<Skeleton className="h-[640px] w-full" />}>
        <RadarView />
      </Suspense>
    </>
  );
}
