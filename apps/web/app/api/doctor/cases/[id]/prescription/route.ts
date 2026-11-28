import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { canAccessCase } from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requireDoctor } from '../../../_lib/doctor-auth';
import { authorizeCaseForRx, metaJson, rxInclude, toRxView } from '../../../_lib/rx';

export const dynamic = 'force-dynamic';

const DRAFTABLE = ['ASSIGNED', 'IN_REVIEW', 'LIVE_CONSULT', 'RX_DRAFTED'];

// GET /api/doctor/cases/[id]/prescription: the case's prescription (draft or signed), or null.
export const GET = withKeyHandling(async (_req: Request, ctx: RouteContext<'/api/doctor/cases/[id]/prescription'>) => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  if (!(await canAccessCase(auth.doctorId, id))) {
    return NextResponse.json({ error: 'ACCESS_EXPIRED', reason: 'ACCESS_EXPIRED' }, { status: 403 });
  }
  const rx = await prisma.prescription.findUnique({ where: { caseId: id }, include: rxInclude });
  await audit(auth.session, 'prescription.read', 'Case', id);
  return NextResponse.json({ prescription: rx ? toRxView(rx) : null });
});

// POST /api/doctor/cases/[id]/prescription: start an empty draft (manual entry; works with no keys).
export const POST = withKeyHandling(async (_req: Request, ctx: RouteContext<'/api/doctor/cases/[id]/prescription'>) => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const denied = await authorizeCaseForRx(auth.doctorId, id);
  if (denied) return denied;

  const existing = await prisma.prescription.findUnique({ where: { caseId: id }, include: rxInclude });
  if (existing) {
    if (existing.doctorId !== auth.doctorId) return NextResponse.json({ error: 'OWNED_BY_OTHER_DOCTOR' }, { status: 409 });
    return NextResponse.json({ prescription: toRxView(existing) });
  }
  const c = await prisma.case.findUniqueOrThrow({ where: { id }, select: { status: true } });
  if (!DRAFTABLE.includes(c.status)) return NextResponse.json({ error: 'CASE_NOT_DRAFTABLE', status: c.status }, { status: 409 });

  const rx = await prisma.prescription.create({
    data: {
      caseId: id,
      doctorId: auth.doctorId,
      dangerSigns: [],
      callScript: metaJson({ draft: { unclearItemIds: [], dropped: [], droppedAlternatives: [] } }),
    },
    include: rxInclude,
  });
  await prisma.case.update({ where: { id }, data: { status: 'RX_DRAFTED' } });
  await audit(auth.session, 'prescription.create', 'Prescription', rx.id, { caseId: id, via: 'manual' });
  return NextResponse.json({ prescription: toRxView(rx) });
});
