import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { withKeyHandling } from '@/lib/api';
import { resolveDoctorId } from '../../_lib/doctor-auth';

export const dynamic = 'force-dynamic';

const MAX_QUEUE_LIMIT = 50;

// PATCH /api/doctor/me/availability { available?, maxQueue? }
// Going unavailable only stops NEW assignments; current cases stay with the doctor.
export const PATCH = withKeyHandling(async (req: Request) => {
  const auth = resolveDoctorId(req);
  if ('error' in auth) return auth.error;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }
  const { available, maxQueue } = (body ?? {}) as { available?: unknown; maxQueue?: unknown };

  const errors: string[] = [];
  if (available !== undefined && typeof available !== 'boolean') errors.push('available must be a boolean');
  if (
    maxQueue !== undefined &&
    (typeof maxQueue !== 'number' || !Number.isInteger(maxQueue) || maxQueue < 1 || maxQueue > MAX_QUEUE_LIMIT)
  ) {
    errors.push(`maxQueue must be an integer between 1 and ${MAX_QUEUE_LIMIT}`);
  }
  if (available === undefined && maxQueue === undefined) errors.push('send available and/or maxQueue');
  if (errors.length) return NextResponse.json({ error: 'INVALID_INPUT', errors }, { status: 400 });

  const exists = await prisma.doctor.findUnique({ where: { id: auth.doctorId }, select: { id: true } });
  if (!exists) return NextResponse.json({ error: 'DOCTOR_NOT_FOUND' }, { status: 404 });

  const doctor = await prisma.doctor.update({
    where: { id: auth.doctorId },
    data: {
      ...(available !== undefined ? { available: available as boolean } : {}),
      ...(maxQueue !== undefined ? { maxQueue: maxQueue as number } : {}),
    },
    select: { id: true, available: true, maxQueue: true },
  });

  await prisma.auditLog.create({
    data: {
      actorType: 'doctor',
      actorId: auth.doctorId,
      action: 'doctor.availability.update',
      entity: 'Doctor',
      entityId: auth.doctorId,
      meta: { available: doctor.available, maxQueue: doctor.maxQueue },
    },
  });

  return NextResponse.json(doctor);
});
