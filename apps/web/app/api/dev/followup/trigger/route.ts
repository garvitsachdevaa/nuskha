import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { fireCheckin, fireReminder, nextCheckinDay } from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';
import { speakOrSilent } from '../../../doctor/_lib/speech';

export const dynamic = 'force-dynamic';

// POST /api/dev/followup/trigger { planId? | patientId?, type: 'REMINDER' | 'CHECKIN' }
// DEMO ONLY (DEMO_MODE not "false"; Docker runs NODE_ENV=production so this is not gated on NODE_ENV):
// fires the plan's next reminder or check-in call right now ("⏩ Day 2, 8:00 AM" on the phone simulator).
export const POST = withKeyHandling(async (req: Request) => {
  if (process.env.DEMO_MODE === 'false') return new NextResponse('Not found', { status: 404 });
  const body = (await req.json().catch(() => null)) as { planId?: unknown; patientId?: unknown; type?: unknown } | null;
  const type = body?.type === 'CHECKIN' ? 'CHECKIN' : body?.type === 'REMINDER' ? 'REMINDER' : null;
  if (!type) return NextResponse.json({ error: 'INVALID_TYPE' }, { status: 400 });

  const plan =
    typeof body?.planId === 'string'
      ? await prisma.followUpPlan.findUnique({ where: { id: body.planId } })
      : typeof body?.patientId === 'string'
        ? await prisma.followUpPlan.findFirst({ where: { patientId: body.patientId, active: true }, orderBy: { createdAt: 'desc' } })
        : null;
  if (!plan) return NextResponse.json({ error: 'NO_PLAN', message: 'Say "yes" to reminders on the explanation call first.' }, { status: 404 });
  if (!plan.active) return NextResponse.json({ error: 'PLAN_INACTIVE' }, { status: 409 });

  if (type === 'REMINDER') {
    const next = await prisma.reminder.findFirst({ where: { planId: plan.id, status: 'PENDING' }, orderBy: { dueAt: 'asc' } });
    if (!next) return NextResponse.json({ error: 'NO_PENDING_REMINDER' }, { status: 404 });
    const r = await fireReminder(next.id, speakOrSilent);
    return NextResponse.json({ type, planId: plan.id, reminderId: next.id, dueAt: next.dueAt.toISOString(), medicines: next.medicineName, ...r });
  }

  const day = await nextCheckinDay(plan.id);
  if (day == null) return NextResponse.json({ error: 'NO_CHECKIN_LEFT' }, { status: 404 });
  const r = await fireCheckin(plan.id, day, speakOrSilent);
  return NextResponse.json({ type, planId: plan.id, day, ...r });
});
