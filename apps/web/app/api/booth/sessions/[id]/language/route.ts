import { NextResponse } from 'next/server';
import { z } from 'zod';
import { LANGS } from '@nuskha/contracts';
import { withKeyHandling } from '@/lib/api';
import { guard, transition } from '../_shared';

export const dynamic = 'force-dynamic';

const Body = z.object({ language: z.enum(LANGS) });

export const POST = withKeyHandling(
  async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });

    const updated = await transition(id, g.session.state, 'CONSENT', { language: parsed.data.language });
    return NextResponse.json({ ok: true, state: updated.state, language: updated.language });
  },
);
