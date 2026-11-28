// OWNER: Garvit. Booth monitor: status + today's activity per booth (GOV_ADMIN only). Aggregates only (R13).
import { NextResponse } from 'next/server';
import { boothRows } from '@nuskha/domain';
import { requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireRole('GOV_ADMIN');
  if (auth instanceof Response) return auth;
  return NextResponse.json({ booths: await boothRows() });
}
