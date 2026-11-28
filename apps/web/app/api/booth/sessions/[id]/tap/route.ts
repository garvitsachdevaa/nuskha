import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleTurn } from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';
import { saveFile } from '@/lib/storage';
import { guard } from '../_shared';

export const dynamic = 'force-dynamic';

const Body = z.object({
  answer: z.union([z.literal('YES'), z.literal('NO'), z.number(), z.string().min(1)]),
});

/**
 * Tap-based fallback for when voice fails. Posts an answer directly ({ answer: "YES" | "NO"
 * | number | choice-string }). Goes through the same state logic without STT/translate.
 */
export const POST = withKeyHandling(
  async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });

    const res = await handleTurn({
      sessionId: id,
      input: { kind: 'tap', answer: parsed.data.answer },
      saveFile,
    });
    return NextResponse.json(res);
  },
);
