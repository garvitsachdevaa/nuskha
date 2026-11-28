// Public prescription verification (the QR on the printout → /verify/<token>). OWNER: Garvit.
// Shows ONLY: doctor name, registration number, date, medicines, signed status.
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
    medicines: rx.items,
  };
}
