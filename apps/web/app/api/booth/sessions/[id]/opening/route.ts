import { NextResponse } from 'next/server';
import { openingPrompt } from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';
import { saveFile } from '@/lib/storage';
import { guard } from '../_shared';

export const dynamic = 'force-dynamic';

// POST /api/booth/sessions/[id]/opening: the one detailed opening question of the structured
// intake, translated and spoken in the patient's language. Idempotent: a refresh replays it.
export const POST = withKeyHandling(
  async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;
    return NextResponse.json(await openingPrompt({ sessionId: id, saveFile }));
  },
);
