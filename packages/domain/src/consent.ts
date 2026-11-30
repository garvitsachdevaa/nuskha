// Consent records (R12): type, language, text version, capture method, time.
// Every change appends a new row; the LATEST row for a subject + type decides (so withdrawal works).
import { prisma, type Consent } from '@nuskha/db';
import { type ConsentKind } from '@nuskha/i18n';
import { auditLog } from './audit';
import { resolveConsentText } from './i18n-resolve';

export type ConsentType = ConsentKind;
export type CaptureMethod = 'VOICE' | 'BUTTON' | 'THUMB' | 'OPERATOR_ASSISTED';

export type RecordConsentInput = {
  patientId?: string;
  sessionId?: string;
  type: ConsentType;
  granted: boolean;
  language: string;
  textVersion: string;
  capturedVia: CaptureMethod;
};

export async function recordConsent(input: RecordConsentInput): Promise<Consent> {
  if (!input.patientId && !input.sessionId) throw new Error('recordConsent needs a patientId or a sessionId');
  // R12: the exact wording the patient agreed to must be reproducible. For non-static
  // languages this triggers one translate-on-demand → persistent cache, so a Consent record
  // written now always resolves to the same bytes later.
  if (!(await resolveConsentText(input.language, input.type, input.textVersion))) {
    throw new Error(`Unknown consent text ${input.type}.${input.textVersion}`);
  }
  const consent = await prisma.consent.create({
    data: {
      patientId: input.patientId ?? null,
      sessionId: input.sessionId ?? null,
      type: input.type,
      granted: input.granted,
      language: input.language,
      textVersion: input.textVersion,
      capturedVia: input.capturedVia,
    },
  });
  await auditLog(
    { actorType: 'PATIENT', actorId: input.patientId ?? null },
    input.granted ? 'CONSENT_GRANTED' : 'CONSENT_REFUSED',
    'Consent',
    consent.id,
    { type: input.type, sessionId: input.sessionId ?? null, textVersion: input.textVersion },
  );
  return consent;
}

export type ConsentSubject = { patientId: string } | { sessionId: string };

/**
 * Has this patient (or booth session) currently got this consent?
 * For a patient this also counts consents captured in their booth sessions before they were identified.
 */
export async function hasConsent(subject: ConsentSubject, type: ConsentType): Promise<boolean> {
  const where =
    'sessionId' in subject
      ? { type, sessionId: subject.sessionId }
      : { type, OR: [{ patientId: subject.patientId }, { session: { patientId: subject.patientId } }] };
  const latest = await prisma.consent.findFirst({
    where,
    orderBy: { createdAt: 'desc' },
    select: { granted: true },
  });
  return latest?.granted === true;
}
