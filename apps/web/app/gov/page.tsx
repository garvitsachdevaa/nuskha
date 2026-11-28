// apps/web/app/gov/page.tsx — OWNER: Garvit. Sends each role to its first screen.
import { redirect } from 'next/navigation';
import { govHome, requireGovPage } from '@/lib/gov';

export const dynamic = 'force-dynamic';

export default async function GovPage() {
  const { role } = await requireGovPage('GOV_ADMIN', 'SURVEILLANCE_OFFICER');
  redirect(govHome(role));
}
