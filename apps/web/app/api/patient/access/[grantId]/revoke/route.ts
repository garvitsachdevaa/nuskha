// OWNER: Garvit. Patient revokes a doctor's access (record itself is kept, R11).
import { NextResponse } from 'next/server';
import { revokeAccess } from '@nuskha/domain';
import { requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(_req: Request, { params }: { params: Promise<{ grantId: string }> }) {
  const auth = await requireRole('PATIENT');
  if (auth instanceof Response) return auth;
  if (auth.session.kind !== 'patient') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const { grantId } = await params;
  const ok = await revokeAccess(grantId, auth.session.patientId);
  if (!ok) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
