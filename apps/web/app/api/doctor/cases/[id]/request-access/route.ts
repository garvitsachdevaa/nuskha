import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { withKeyHandling } from '@/lib/api';
import { requestAccess, startAccessRequestCall } from '@nuskha/domain';
import { speakOrSilent } from '../../../_lib/speech';
import { requireDoctor } from '../../../_lib/doctor-auth';

export const dynamic = 'force-dynamic';

// POST /api/doctor/cases/[id]/request-access: queue a CONSENT call asking the patient to re-grant
// access (R11/R12). The call itself is voiced by the call engine in A6.
export const POST = withKeyHandling(
  async (_req: Request, ctx: RouteContext<'/api/doctor/cases/[id]/request-access'>) => {
    const auth = await requireDoctor();
    if (auth instanceof Response) return auth;
    const { id } = await ctx.params;

    // Only a doctor who was previously granted access to this case may ask for it again.
    const c = await prisma.case.findUnique({
      where: { id },
      select: { id: true, accessGrants: { where: { doctorId: auth.doctorId }, select: { id: true }, take: 1 } },
    });
    if (!c) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    if (c.accessGrants.length === 0) return NextResponse.json({ error: 'NO_PRIOR_ACCESS' }, { status: 403 });

    // G6 re-uses an open request for the same case + doctor and audit-logs new ones.
    const startedAt = Date.now();
    const call = await requestAccess(id, auth.doctorId);
    await startAccessRequestCall(call.id, speakOrSilent); // A6: rings the patient (no-op if already voiced)
    return NextResponse.json({ requested: true, callId: call.id, alreadyPending: call.createdAt.getTime() < startedAt });
  },
);
