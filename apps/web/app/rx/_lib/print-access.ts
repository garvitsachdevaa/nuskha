// Pure R4 + access decision for the printable prescription (unit-tested; used by print-data.ts).
import type { Session } from '@/lib/session';

export type PrintSubject = {
  status: string;
  signedAt: Date | null;
  doctorId: string;
  assignedDoctorId: string | null;
  boothId: string;
};

/** 404 for anything unsigned (R4: drafts look like "not found"); 401/403 for missing/other sessions. */
export function printAccess(rx: PrintSubject | null, session: Session | null): 200 | 401 | 403 | 404 {
  if (!session) return 401;
  if (!rx || rx.status !== 'SIGNED' || !rx.signedAt) return 404;
  if (session.kind !== 'staff') return 403;
  if (session.role === 'DOCTOR' && session.doctorId && (session.doctorId === rx.doctorId || session.doctorId === rx.assignedDoctorId)) return 200;
  if (session.role === 'OPERATOR' && session.boothId && session.boothId === rx.boothId) return 200;
  return 403;
}
