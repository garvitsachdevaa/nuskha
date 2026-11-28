import { NextResponse } from 'next/server';
import { requireRole, type Session } from '@/lib/auth';

/**
 * Doctor API guard on top of G5's requireRole('DOCTOR'):
 *   const auth = await requireDoctor(); if (auth instanceof Response) return auth;
 * No session → 401, wrong role → 403, a DOCTOR user without a linked doctor profile → 403.
 */
export async function requireDoctor(): Promise<{ doctorId: string; session: Session } | Response> {
  const r = await requireRole('DOCTOR');
  if (r instanceof Response) return r;
  const doctorId = r.session.kind === 'staff' ? r.session.doctorId : undefined;
  if (!doctorId) return NextResponse.json({ error: 'FORBIDDEN', reason: 'NO_DOCTOR_PROFILE' }, { status: 403 });
  return { doctorId, session: r.session };
}
