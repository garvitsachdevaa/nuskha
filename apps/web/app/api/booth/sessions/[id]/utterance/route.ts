import { NextResponse } from 'next/server';
import { handleTurn } from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';
import { saveFile } from '@/lib/storage';
import { guard } from '../_shared';

export const dynamic = 'force-dynamic';

export const POST = withKeyHandling(
  async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;

    const form = await req.formData();
    const file = form.get('audio');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'audio required' }, { status: 400 });
    }
    const buf = Buffer.from(await file.arrayBuffer());
    const res = await handleTurn({
      sessionId: id,
      input: { kind: 'voice', audio: buf, mimeType: file.type || 'audio/webm' },
      saveFile,
    });
    return NextResponse.json(res);
  },
);
