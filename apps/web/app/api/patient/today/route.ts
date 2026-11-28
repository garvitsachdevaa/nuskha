// OWNER: Garvit. Today's medicine times (IST) from active, signed plans.
import { NextResponse } from 'next/server';
import { patientToday } from '@nuskha/domain';
import { requirePatient } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requirePatient();
  if (auth instanceof Response) return auth;
  return NextResponse.json({ items: await patientToday(auth.patientId) });
}
