import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { withKeyHandling } from '@/lib/api';
import type { DoctorMe } from '@/components/doctor/types';
import { requireDoctor } from '../_lib/doctor-auth';

export const dynamic = 'force-dynamic';

// GET /api/doctor/me: header info for the doctor app (name, availability, queue limit).
export const GET = withKeyHandling(async () => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const d = await prisma.doctor.findUnique({
    where: { id: auth.doctorId },
    select: {
      id: true, name: true, qualification: true, registrationNumber: true, specialties: true,
      available: true, maxQueue: true, onCall: true, signatureUrl: true,
    },
  });
  if (!d) return NextResponse.json({ error: 'DOCTOR_NOT_FOUND' }, { status: 404 });
  return NextResponse.json(d satisfies DoctorMe);
});
