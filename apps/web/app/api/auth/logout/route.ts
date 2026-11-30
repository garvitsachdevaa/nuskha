import { NextResponse } from 'next/server';
import { clearSession, type Area } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const AREAS: Area[] = ['booth', 'doctor', 'gov', 'patient'];

// POST /api/auth/logout?area=doctor logs out of that part of the service only (other tabs, e.g. the
// booth, stay logged in). Without an area: log out of everything.
export async function POST(req: Request) {
  const area = new URL(req.url).searchParams.get('area') as Area | null;
  await clearSession(area && AREAS.includes(area) ? area : undefined);
  return NextResponse.json({ ok: true });
}
