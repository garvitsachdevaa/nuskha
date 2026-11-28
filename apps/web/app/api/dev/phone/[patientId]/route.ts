import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';

export const dynamic = 'force-dynamic';

const DEMO_PHONE = '9000000001'; // seeded Shubham

// GET /api/dev/phone/[patientId]: the phone simulator's identity + any call ringing now.
// "demo" resolves to the seeded patient. Demo mode only.
export async function GET(_req: Request, ctx: RouteContext<'/api/dev/phone/[patientId]'>) {
  if (process.env.DEMO_MODE === 'false') return new NextResponse('Not found', { status: 404 });
  const { patientId } = await ctx.params;
  try {
    const patient =
      patientId === 'demo'
        ? await prisma.patient.findFirst({ where: { phone: DEMO_PHONE }, select: { id: true, name: true, phone: true } })
        : await prisma.patient.findUnique({ where: { id: patientId }, select: { id: true, name: true, phone: true } });
    if (!patient) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    const ringing = await prisma.callLog.findFirst({
      where: { patientId: patient.id, status: 'RINGING' },
      orderBy: { createdAt: 'desc' },
      select: { id: true, type: true, status: true },
    });
    return NextResponse.json({
      patientId: patient.id,
      firstName: patient.name.split(/\s+/)[0] ?? patient.name,
      phoneMasked: patient.phone.replace(/\d(?=\d{4})/g, '•'),
      ringing: ringing ? { callId: ringing.id, type: ringing.type } : null,
    });
  } catch {
    return NextResponse.json({ error: 'DATABASE_UNAVAILABLE' }, { status: 503 });
  }
}
