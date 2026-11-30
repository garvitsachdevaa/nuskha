// Loads a SIGNED prescription for printing (A5). R4: anything not signed is "not found".
// Access: the assigned/prescribing DOCTOR, or an OPERATOR of the booth where the case was opened.
import { prisma } from '@nuskha/db';
import type { Session } from '@/lib/session';
import { audit } from '@/lib/audit';
import { printAccess } from './print-access';
import type { LabelTemplates } from './labels';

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
  /** Patient-language labels translated at signing (languages without reviewed labels). */
  labels: Partial<LabelTemplates> | null;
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
          session: { select: { boothId: true, language: true, booth: { select: { name: true, district: true, state: true } } } },
        },
      },
    },
  });
  // R4: nothing before signature (same answer as "doesn't exist"); then doctor/operator access.
  const decision = printAccess(
    rx ? { status: rx.status, signedAt: rx.signedAt, doctorId: rx.doctorId, assignedDoctorId: rx.case.assignedDoctorId, boothId: rx.case.session.boothId } : null,
    session,
  );
  if (decision !== 200 || !rx || !rx.signedAt) return { ok: false, status: decision === 200 ? 404 : decision };

  await audit(session, 'prescription.print.read', 'Prescription', rx.id, { caseId: rx.caseId });

  const script = (rx.callScript ?? {}) as { translationAvailable?: boolean; signatureUrl?: string | null; labels?: Partial<LabelTemplates> | null };
  return {
    ok: true,
    data: {
      id: rx.id,
      qrToken: rx.qrToken,
      signedAt: rx.signedAt.toISOString(),
      language: rx.case.session.language ?? rx.case.patient.preferredLanguage, // this visit's language; instructions are in it only if translationAvailable
      translationAvailable: script.translationAvailable ?? false,
      labels: script.labels ?? null,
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

/**
 * The same, trying each login this browser has that may print (booth staff, then the doctor): each area
 * has its own login, so a booth and a doctor can be logged in side by side.
 */
export async function loadPrintableForAny(id: string, sessions: (Session | null)[]) {
  let last = await loadPrintable(id, null);
  for (const s of sessions) {
    if (!s) continue;
    last = await loadPrintable(id, s);
    if (last.ok) return last;
  }
  return last;
}
