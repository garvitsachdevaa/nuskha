import { NextResponse } from 'next/server';
import { getSession, type Area } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const AREAS: Area[] = ['booth', 'doctor', 'gov', 'patient'];

// Who am I? ?area=doctor gives that part's login; without it, the first login found. Never returns the token.
export async function GET(req: Request) {
  const area = new URL(req.url).searchParams.get('area') as Area | null;
  return NextResponse.json({ session: await getSession(area && AREAS.includes(area) ? area : undefined) });
}
