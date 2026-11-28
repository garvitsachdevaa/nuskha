// OWNER: Garvit. Patient answers a doctor's access request from the app: { accept: boolean }.
// (The same request can be answered on the phone via Abhinav's CONSENT call.)
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { answerAccessRequest } from '@nuskha/domain';
import { requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const Body = z.object({ accept: z.boolean() });

export async function POST(req: Request, { params }: { params: Promise<{ callId: string }> }) {
  const auth = await requireRole('PATIENT');
  if (auth instanceof Response) return auth;
  if (auth.session.kind !== 'patient') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });

  const { callId } = await params;
  const result = await answerAccessRequest(callId, auth.session.patientId, parsed.data.accept);
  if (!result) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return NextResponse.json({
    ok: true,
    accepted: result.accepted,
    ...(result.accepted ? { expiresAt: result.grant.expiresAt } : {}),
  });
}
