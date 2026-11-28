import { NextResponse } from 'next/server';
import { withKeyHandling } from '@/lib/api';
import { guard, transition } from '../../_shared';

export const dynamic = 'force-dynamic';

/** Operator clicks "Skip" or "Done" on the report screen → advance to CONFIRMATION. */
export const POST = withKeyHandling(
  async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;
    const updated = await transition(id, g.session.state, 'CONFIRMATION');
    return NextResponse.json({ ok: true, state: updated.state });
  },
);
