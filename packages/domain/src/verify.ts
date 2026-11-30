// Public prescription verification (the QR on the printout → /verify/<token>). OWNER: Garvit.
// Shows ONLY: doctor name, registration number, date, medicines, signed status, prescription number,
// facility, and a minimal patient match key (initials, age, sex) so the pharmacist can check the person.
// Never: diagnosis, advice, patient name / phone / address, case details.
import { prisma } from '@nuskha/db';
import { auditLog } from './audit';

export type VerifiedRx =
  | { found: false }
  | {
      found: true;
      doctorName: string;
      registrationNumber: string;
      council: string;
      signedAt: Date;
      rxNo: string;
      facility: string;
      validUntil: Date;
      patient: { initials: string; age: number; sex: string };
      medicines: {
        medicineGeneric: string;
        medicineBrand: string | null;
        strength: string | null;
        form: string | null;
        dose: string;
        frequency: string;
        durationDays: number;
        allowedAlternatives: string[];
      }[];
    };

/** Tokens are cuids; reject anything else before touching the DB. */
const TOKEN = /^[a-z0-9]{20,40}$/;

export async function verifyPrescription(token: string): Promise<VerifiedRx> {
  if (!TOKEN.test(token)) return { found: false };
  const rx = await prisma.prescription.findUnique({
    where: { qrToken: token },
    select: {
      id: true,
      status: true,
      signedAt: true,
      doctor: { select: { name: true, registrationNumber: true, council: true } },
      case: { select: { patient: { select: { name: true, age: true, sex: true } }, session: { select: { booth: { select: { name: true } } } } } },
      items: {
        select: {
          medicineGeneric: true, medicineBrand: true, strength: true, form: true,
          dose: true, frequency: true, durationDays: true, allowedAlternatives: true,
        },
      },
    },
  });
  // Unsigned drafts are indistinguishable from unknown tokens (R4: nothing before signing).
  if (!rx || rx.status !== 'SIGNED' || !rx.signedAt) return { found: false };
  await auditLog({ actorType: 'PUBLIC' }, 'RX_VERIFIED', 'Prescription', rx.id);
  return {
    found: true,
    doctorName: rx.doctor.name,
    registrationNumber: rx.doctor.registrationNumber,
    council: rx.doctor.council,
    signedAt: rx.signedAt,
    rxNo: `RX-${rx.id.slice(-8).toUpperCase()}`,
    facility: rx.case.session.booth.name,
    validUntil: new Date(rx.signedAt.getTime() + Math.max(1, ...rx.items.map((i) => i.durationDays)) * 86_400_000),
    patient: {
      initials: rx.case.patient.name
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => w[0]!.toUpperCase())
        .join('.'),
      age: rx.case.patient.age,
      sex: rx.case.patient.sex,
    },
    medicines: rx.items,
  };
}
