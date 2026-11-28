// OWNER: Garvit. Radar alerts list (GOV_ADMIN, SURVEILLANCE_OFFICER). Aggregates only.
import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireRole('GOV_ADMIN', 'SURVEILLANCE_OFFICER');
  if (auth instanceof Response) return auth;
  const alerts = await prisma.radarAlert.findMany({ orderBy: { createdAt: 'desc' }, take: 200 });
  return NextResponse.json({ alerts });
}
