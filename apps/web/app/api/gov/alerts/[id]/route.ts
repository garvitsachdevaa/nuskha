// OWNER: Garvit. Review an alert: PATCH { status: UNDER_REVIEW | CONFIRMED | DISMISSED, notes? }.
// Only SURVEILLANCE_OFFICER or GOV_ADMIN. Every change is audited. Nothing is auto-published.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { updateAlertStatus } from '@nuskha/domain';
import { requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const Body = z.object({
  status: z.enum(['UNDER_REVIEW', 'CONFIRMED', 'DISMISSED']),
  notes: z.string().max(2000).optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole('SURVEILLANCE_OFFICER', 'GOV_ADMIN');
  if (auth instanceof Response) return auth;
  if (auth.session.kind !== 'staff') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });

  const { id } = await params;
  const r = await updateAlertStatus({
    alertId: id,
    status: parsed.data.status,
    notes: parsed.data.notes,
    actor: { actorType: auth.session.role, actorId: auth.session.userId },
  });
  if (!r.ok) {
    return NextResponse.json({ error: r.reason }, { status: r.reason === 'NOT_FOUND' ? 404 : 409 });
  }
  return NextResponse.json({ alert: r.alert });
}
