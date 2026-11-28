// OWNER: Garvit. Demo-only realtime check: POST { room, message } → emits 'test:ping' to that room.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { emitRealtime } from '@nuskha/providers';

export const dynamic = 'force-dynamic';

const Body = z.object({ room: z.string().min(1).max(100), message: z.string().max(500) });

export async function POST(req: Request) {
  if (process.env.DEMO_MODE === 'false') return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  await emitRealtime(parsed.data.room, 'test:ping', { message: parsed.data.message, at: new Date().toISOString() });
  return NextResponse.json({ ok: true });
}
