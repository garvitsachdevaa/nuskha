// Loads a SIGNED prescription for printing (A5). R4: anything not signed is "not found".
// Access: the assigned/prescribing DOCTOR, or an OPERATOR of the booth where the case was opened.
import { prisma } from '@nuskha/db';
import type { Session } from '@/lib/session';
import { audit } from '@/lib/audit';

export type PrintableItem = {
  id: string;
  medicineGeneric: string;
  medicineBrand: string | null;
  strength: string | null;
  form: string | null;
  dose: string;
  frequency: string;
  timing: string;
  durationDays: number;
  instructionsEn: string | null;
  instructionsPatient: string | null;
  allowedAlternatives: string[];
};

export type Printable = {
  id: string;
  qrToken: string;
  signedAt: string;
  /** The patient's language (for labels). */
  language: string;
  /** false → the instructions were signed in English (no translation key at the time). */
  translationAvailable: boolean;
  doctor: { name: string; qualification: string; registrationNumber: string; council: string; signatureUrl: string | null };
  booth: { name: string; district: string; state: string };
  patient: { name: string; age: number; sex: string };
  caseId: string;
  provisionalDiagnosis: string | null;
  adviceEn: string | null;
  advicePatient: string | null;
  dangerSigns: string[];
  dangerSignsPatient: string[];
  followUpDays: number | null;
  items: PrintableItem[];
};

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export async function loadPrintable(
  id: string,
  session: Session | null,
): Promise<{ ok: true; data: Printable } | { ok: false; status: 401 | 403 | 404 }> {
  if (!session) return { ok: false, status: 401 };
  const rx = await prisma.prescription.findUnique({
    where: { id },
    include: {
      items: { orderBy: { id: 'asc' } },
      doctor: { select: { name: true, qualification: true, registrationNumber: true, council: true, signatureUrl: true } },
      case: {
        select: {
          id: true,
          assignedDoctorId: true,
          patient: { select: { name: true, age: true, sex: true, preferredLanguage: true } },
          session: { select: { boothId: true, booth: { select: { name: true, district: true, state: true } } } },
        },
      },
    },
  });
  // R4: nothing before signature. Same answer as "doesn't exist", so drafts can't be probed.
  if (!rx || rx.status !== 'SIGNED' || !rx.signedAt) return { ok: false, status: 404 };

  const allowed =
    session.kind === 'staff' &&
    ((session.role === 'DOCTOR' && !!session.doctorId && (session.doctorId === rx.doctorId || session.doctorId === rx.case.assignedDoctorId)) ||
      (session.role === 'OPERATOR' && !!session.boothId && session.boothId === rx.case.session.boothId));
  if (!allowed) return { ok: false, status: 403 };

  await audit(session, 'prescription.print.read', 'Prescription', rx.id, { caseId: rx.caseId });

  const script = (rx.callScript ?? {}) as { translationAvailable?: boolean; signatureUrl?: string | null };
  return {
    ok: true,
    data: {
      id: rx.id,
      qrToken: rx.qrToken,
      signedAt: rx.signedAt.toISOString(),
      language: rx.case.patient.preferredLanguage, // labels; instructions are in it only if translationAvailable
      translationAvailable: script.translationAvailable ?? false,
      // Signature snapshot taken at signing; falls back to the profile for prescriptions signed before A5.
      doctor: { ...rx.doctor, signatureUrl: script.signatureUrl ?? rx.doctor.signatureUrl },
      booth: rx.case.session.booth,
      patient: { name: rx.case.patient.name, age: rx.case.patient.age, sex: rx.case.patient.sex },
      caseId: rx.case.id,
      provisionalDiagnosis: rx.provisionalDiagnosis,
      adviceEn: rx.adviceEn,
      advicePatient: rx.advicePatient,
      dangerSigns: strings(rx.dangerSigns),
      dangerSignsPatient: strings(rx.dangerSignsPatient),
      followUpDays: rx.followUpDays,
      items: rx.items.map((i) => ({
        id: i.id,
        medicineGeneric: i.medicineGeneric,
        medicineBrand: i.medicineBrand,
        strength: i.strength,
        form: i.form,
        dose: i.dose,
        frequency: i.frequency,
        timing: i.timing,
        durationDays: i.durationDays,
        instructionsEn: i.instructionsEn,
        instructionsPatient: i.instructionsPatient,
        allowedAlternatives: i.allowedAlternatives,
      })),
    },
  };
}
