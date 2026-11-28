import { NextResponse } from 'next/server';

// TEMPORARY until Garvit's G5 auth is on this branch. Same calling pattern as G5's requireRole:
//   const auth = requireDoctor(req); if (auth instanceof Response) return auth;
// After G5: `const r = await requireRole('DOCTOR'); if (r instanceof Response) return r;`
//           `const doctorId = r.session.kind === 'staff' ? r.session.doctorId : undefined;`
// Demo mode only: the doctor is identified by the `x-doctor-id` header or `?doctorId=` query
// (the doctor UI sends the header from its demo doctor picker). With DEMO_MODE=false: 401.
export function requireDoctor(req: Request): { doctorId: string } | Response {
  if (process.env.DEMO_MODE === 'false') {
    return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  }
  const doctorId = req.headers.get('x-doctor-id') ?? new URL(req.url).searchParams.get('doctorId');
  if (!doctorId) {
    return NextResponse.json(
      { error: 'UNAUTHENTICATED', message: 'Pick a demo doctor (doctor login arrives with G5).' },
      { status: 401 },
    );
  }
  return { doctorId };
}
