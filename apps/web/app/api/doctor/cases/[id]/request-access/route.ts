import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { withKeyHandling } from '@/lib/api';
import { requireDoctor } from '../../../_lib/doctor-auth';
import { auditDoctor } from '../../../_lib/audit';
import { requestAccess } from '../../../_lib/access';

export const dynamic = 'force-dynamic';

// POST /api/doctor/cases/[id]/request-access: queue a CONSENT call asking the patient to re-grant
// access (R11/R12). The call itself is voiced by the call engine in A6.
export const POST = withKeyHandling(
  async (req: Request, ctx: RouteContext<'/api/doctor/cases/[id]/request-access'>) => {
    const auth = requireDoctor(req);
    if (auth instanceof Response) return auth;
    const { id } = await ctx.params;

    // Only a doctor who was previously granted access to this case may ask for it again.
    const c = await prisma.case.findUnique({
      where: { id },
      select: { id: true, accessGrants: { where: { doctorId: auth.doctorId }, select: { id: true }, take: 1 } },
    });
    if (!c) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    if (c.accessGrants.length === 0) return NextResponse.json({ error: 'NO_PRIOR_ACCESS' }, { status: 403 });

    const r = await requestAccess(id, auth.doctorId);
    await auditDoctor(auth.doctorId, 'case.access_requested', 'Case', id, { callId: r.callId, created: r.created });
    return NextResponse.json({ requested: true, callId: r.callId, alreadyPending: !r.created });
  },
);
