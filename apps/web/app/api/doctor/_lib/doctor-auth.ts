import { NextResponse } from 'next/server';

// TEMPORARY until Garvit's G5 auth lands (`requireRole('DOCTOR')` + session.doctorId).
// Demo mode only: the doctor is identified by the `x-doctor-id` header or `?doctorId=` query.
// Outside demo mode this fails closed (401). Replace the body with requireRole('DOCTOR') after G5.
export function resolveDoctorId(req: Request): { doctorId: string } | { error: Response } {
  if (process.env.DEMO_MODE === 'false') {
    return { error: NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 }) };
  }
  const doctorId = req.headers.get('x-doctor-id') ?? new URL(req.url).searchParams.get('doctorId');
  if (!doctorId) {
    return {
      error: NextResponse.json(
        { error: 'UNAUTHENTICATED', message: 'Doctor login arrives with G5. Demo: pass x-doctor-id or ?doctorId=.' },
        { status: 401 },
      ),
    };
  }
  return { doctorId };
}
