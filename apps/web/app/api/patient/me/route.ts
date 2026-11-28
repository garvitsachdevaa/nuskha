// OWNER: Garvit. The logged-in patient's name and language (for the PWA header).
import { NextResponse } from 'next/server';
import { patientProfile } from '@nuskha/domain';
import { requirePatient } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requirePatient();
  if (auth instanceof Response) return auth;
  const me = await patientProfile(auth.patientId);
  if (!me) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return NextResponse.json({ patient: me });
}
