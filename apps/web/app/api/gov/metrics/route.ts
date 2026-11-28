// OWNER: Garvit. Headline numbers for the gov dashboard (GOV_ADMIN only). Aggregates only (R13).
// G10 adds teach-back success rate and reminders-taken %.
import { NextResponse } from 'next/server';
import { govMetrics } from '@nuskha/domain';
import { requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireRole('GOV_ADMIN');
  if (auth instanceof Response) return auth;
  return NextResponse.json(await govMetrics());
}
