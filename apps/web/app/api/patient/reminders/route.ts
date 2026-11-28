// OWNER: Garvit. Reminder plans: GET; PATCH { planId, active } to stop/start,
// or PATCH { planId, from: "08:00", to: "09:00" } to change a call time.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { moveReminderSlot, patientReminderPlans, setPlanActive } from '@nuskha/domain';
import { requirePatient } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requirePatient();
  if (auth instanceof Response) return auth;
  return NextResponse.json({ plans: await patientReminderPlans(auth.patientId) });
}

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Body = z.union([
  z.object({ planId: z.string(), active: z.boolean() }),
  z.object({ planId: z.string(), from: HHMM, to: HHMM }),
]);

export async function PATCH(req: Request) {
  const auth = await requirePatient();
  if (auth instanceof Response) return auth;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  const b = parsed.data;

  if ('active' in b) {
    const ok = await setPlanActive(auth.patientId, b.planId, b.active);
    return ok ? NextResponse.json({ ok: true, active: b.active }) : NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  }
  const moved = await moveReminderSlot(auth.patientId, b.planId, b.from, b.to);
  return moved === null
    ? NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
    : NextResponse.json({ ok: true, moved });
}
