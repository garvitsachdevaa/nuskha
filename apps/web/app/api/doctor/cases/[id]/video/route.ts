import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { ROOMS } from '@nuskha/contracts';
import { emitRealtime } from '@nuskha/providers';
import { withKeyHandling } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requireDoctor } from '../../../_lib/doctor-auth';
import { authorizeCaseForRx } from '../../../_lib/rx';
import { patientAtBooth } from '../../../_lib/qa';
import { roomFor } from '../../../_lib/video';

export const dynamic = 'force-dynamic';

// POST /api/doctor/cases/[id]/video: start a video consult (A8). Sets consultMode = VIDEO so the
// prescribing rules unlock LIST_A (R10), returns the room, and tells the booth (video:start) if the
// patient is still there. Works with no keys (VIDEO_PROVIDER=mock → local camera preview).
export const POST = withKeyHandling(async (_req: Request, ctx: RouteContext<'/api/doctor/cases/[id]/video'>) => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const denied = await authorizeCaseForRx(auth.doctorId, id);
  if (denied) return denied;

  const signed = await prisma.prescription.findFirst({ where: { caseId: id, status: 'SIGNED' }, select: { id: true } });
  const before = await prisma.case.findUniqueOrThrow({ where: { id }, select: { consultMode: true } });
  if (!signed && before.consultMode !== 'VIDEO') {
    await prisma.case.update({ where: { id }, data: { consultMode: 'VIDEO' } });
  }

  const room = roomFor(id);
  const booth = await patientAtBooth(id);
  // Booth side is Dev's (it can show the same room); event name pending in contracts (Garvit).
  if (booth.present) await emitRealtime(ROOMS.booth(booth.sessionId), 'video:start', { caseId: id, provider: room.provider, roomUrl: room.roomUrl });

  await audit(auth.session, 'case.video_start', 'Case', id, { provider: room.provider, from: before.consultMode, boothNotified: booth.present });
  return NextResponse.json({ ...room, consultMode: signed ? before.consultMode : 'VIDEO', boothNotified: booth.present });
});
