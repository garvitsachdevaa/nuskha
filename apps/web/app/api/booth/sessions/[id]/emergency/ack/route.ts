// Operator confirms "108 called" on the emergency screen (R2). Audited; stops the operator alert.
import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { withKeyHandling } from '@/lib/api';
import { guard } from '../../_shared';

export const dynamic = 'force-dynamic';

export const POST = withKeyHandling(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const g = await guard(id);
  if ('response' in g) return g.response;
  const auth = await requireRole('OPERATOR');
  if (auth instanceof Response) return auth;
  await audit(auth.session, 'EMERGENCY_ACK', 'BoothSession', id, { action: '108_CALLED', state: g.session.state });
  return NextResponse.json({ ok: true });
});
