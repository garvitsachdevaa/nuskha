import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { withKeyHandling } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requireDoctor } from '../../../_lib/doctor-auth';
import { authorizeCaseForRx } from '../../../_lib/rx';

export const dynamic = 'force-dynamic';

const MODES = ['ASYNC', 'LIVE_AUDIO', 'VIDEO'] as const;

// POST /api/doctor/cases/[id]/consult-mode { mode }: e.g. "Start video consult" unlocks LIST_A (R10).
// The video panel itself is a stub until A8.
export const POST = withKeyHandling(async (req: Request, ctx: RouteContext<'/api/doctor/cases/[id]/consult-mode'>) => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const denied = await authorizeCaseForRx(auth.doctorId, id);
  if (denied) return denied;

  const body = (await req.json().catch(() => null)) as { mode?: unknown } | null;
  const mode = MODES.find((m) => m === body?.mode);
  if (!mode) return NextResponse.json({ error: 'INVALID_MODE' }, { status: 400 });

  const signed = await prisma.prescription.findFirst({ where: { caseId: id, status: 'SIGNED' }, select: { id: true } });
  if (signed) return NextResponse.json({ error: 'ALREADY_SIGNED' }, { status: 409 });

  const before = await prisma.case.findUniqueOrThrow({ where: { id }, select: { consultMode: true } });
  const c = await prisma.case.update({ where: { id }, data: { consultMode: mode }, select: { consultMode: true } });
  await audit(auth.session, 'case.consult_mode', 'Case', id, { from: before.consultMode, to: mode });
  return NextResponse.json(c);
});
