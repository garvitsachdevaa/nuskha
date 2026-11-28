import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';

export const dynamic = 'force-dynamic';

// GET /api/dev/doctors: demo doctor picker for the doctor app until G5 login is on this branch.
// Demo mode only. Returns names and specialties only.
export async function GET() {
  if (process.env.DEMO_MODE === 'false') return new NextResponse('Not found', { status: 404 });
  try {
    const doctors = await prisma.doctor.findMany({
      where: { verified: true },
      select: { id: true, name: true, specialties: true },
      orderBy: { name: 'asc' },
    });
    return NextResponse.json({ doctors });
  } catch {
    return NextResponse.json({ doctors: [], error: 'DATABASE_UNAVAILABLE' }, { status: 503 });
  }
}
