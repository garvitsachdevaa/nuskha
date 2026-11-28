// OWNER: Garvit. Visits, signed prescriptions (R4) and uploaded reports. No doctor-only fields (R3).
import { NextResponse } from 'next/server';
import { patientHistory } from '@nuskha/domain';
import { requirePatient } from '@/lib/auth';
import { audit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requirePatient();
  if (auth instanceof Response) return auth;
  const history = await patientHistory(auth.patientId);
  await audit({ kind: 'patient', patientId: auth.patientId }, 'READ', 'PatientHistory', auth.patientId);
  return NextResponse.json(history);
}
