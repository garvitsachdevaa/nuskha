// OWNER: Garvit. Patient taps "I took it" on today's medicine.
import { NextResponse } from 'next/server';
import { markReminderTaken } from '@nuskha/domain';
import { requirePatient } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePatient();
  if (auth instanceof Response) return auth;
  const ok = await markReminderTaken(auth.patientId, (await params).id);
  if (!ok) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return NextResponse.json({ ok: true, status: 'TAKEN' });
}
