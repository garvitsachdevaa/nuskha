import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@nuskha/db';
import { createSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const Body = z.object({
  phone: z.string().regex(/^\d{10}$/, '10-digit phone'),
  otp: z.string().min(4),
  patientId: z.string().optional(), // chosen from `choices` when a phone is shared
});

// Patient login: phone + OTP. Only the demo OTP exists for now (no SMS provider).
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  const { phone, otp, patientId } = parsed.data;

  if (process.env.DEMO_MODE === 'false') {
    return NextResponse.json(
      { error: 'OTP_NOT_CONFIGURED', message: 'Real SMS OTP is not set up; patient login works in demo mode only.' },
      { status: 503 },
    );
  }
  if (otp !== (process.env.DEMO_OTP || '123456')) {
    return NextResponse.json({ error: 'INVALID_OTP' }, { status: 401 });
  }

  const patients = await prisma.patient.findMany({
    where: { phone },
    select: { id: true, name: true, age: true },
    orderBy: { createdAt: 'asc' },
  });
  if (patients.length === 0) return NextResponse.json({ error: 'NO_PATIENT' }, { status: 404 });

  // Shared family phone: ask "Who is this for?"
  if (!patientId && patients.length > 1) {
    return NextResponse.json({ choices: patients });
  }
  const patient = patientId ? patients.find((p) => p.id === patientId) : patients[0];
  if (!patient) return NextResponse.json({ error: 'NO_PATIENT' }, { status: 404 });

  await createSession({ kind: 'patient', patientId: patient.id });
  return NextResponse.json({ ok: true, name: patient.name, home: '/patient' });
}
