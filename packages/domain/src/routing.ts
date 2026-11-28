// STUB (Garvit, G4). Abhinav replaces the body in A1. Keep the signature stable:
// Dev calls assignCase() on case submit and on emergency.
import { prisma } from '@nuskha/db';

export async function assignCase(
  caseId: string,
  _opts: { excludeDoctorId?: string } = {},
): Promise<{ doctorId: string | null; etaMinutes: number }> {
  const doc = await prisma.doctor.findFirst({ where: { verified: true, available: true } });
  if (!doc) return { doctorId: null, etaMinutes: 30 };
  await prisma.case.update({
    where: { id: caseId },
    data: { assignedDoctorId: doc.id, status: 'ASSIGNED', assignedAt: new Date() },
  });
  return { doctorId: doc.id, etaMinutes: 15 };
}
