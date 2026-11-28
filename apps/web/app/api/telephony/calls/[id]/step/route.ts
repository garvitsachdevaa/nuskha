import { NextResponse } from 'next/server';
import { getTurn } from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';
import { telephonyGate } from '../../../_lib/gate';

export const dynamic = 'force-dynamic';

// GET /api/telephony/calls/[id]/step: what the phone should play now, and what it should collect.
export const GET = withKeyHandling(async (_req: Request, ctx: RouteContext<'/api/telephony/calls/[id]/step'>) => {
  const gate = telephonyGate();
  if (gate) return gate;
  const { id } = await ctx.params;
  const t = await getTurn(id);
  if ('error' in t) return NextResponse.json(t, { status: t.error === 'NOT_FOUND' ? 404 : 409 });
  return NextResponse.json(t);
});
