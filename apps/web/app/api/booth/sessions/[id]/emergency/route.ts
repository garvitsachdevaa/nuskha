import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withKeyHandling } from '@/lib/api';
import { guard, transition } from '../_shared';

export const dynamic = 'force-dynamic';

const Body = z
  .object({
    reason: z.string().optional(),
    flagId: z.string().optional(),
  })
  .optional();

/** Red-flag reasons for the operator strip on the emergency screen (English labels). */
export const GET = withKeyHandling(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const g = await guard(id);
  if ('response' in g) return g.response;
  const flags = (g.ctx.flags ?? []).map((f) => f.label).filter(Boolean);
  return NextResponse.json({ flags: [...new Set(flags)] });
});

/**
 * Operator-triggered emergency. Pure state flip here; booth-turn.ts (D4) runs the
 * full emergency handler (Case creation, routing, Tele-MANAS branch). This route
 * exists so the operator panel's manual "Emergency" button always works, even if
 * the voice pipeline is unavailable.
 */
export const POST = withKeyHandling(
  async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;

    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    const body = parsed.success ? parsed.data ?? {} : {};

    const flags = body.flagId
      ? [{ ruleId: body.flagId, label: body.reason ?? body.flagId }]
      : body.reason
        ? [{ ruleId: 'MANUAL', label: body.reason }]
        : [{ ruleId: 'MANUAL', label: 'Operator-triggered emergency' }];

    const updated = await transition(id, g.session.state, 'EMERGENCY', {
      emergency: true,
      context: {
        ...g.ctx,
        flags: [...(g.ctx.flags ?? []), ...flags],
      },
    });
    return NextResponse.json({ ok: true, state: updated.state, emergency: true });
  },
);
