// Prescription service for the doctor APIs (A4): authorisation, view model, draft metadata, explainer input.
import { NextResponse } from 'next/server';
import { prisma, type Prisma } from '@nuskha/db';
import {
  allMedicineNames,
  canAccessCase,
  checkItem,
  draftHash,
  matchMedicine,
  mentionedIn,
  normaliseName,
  MEDICINE_CATALOG,
  PRESCRIBING_RULES,
  type ConsultMode,
} from '@nuskha/domain';
import { LANG_NAMES, type LangCode } from '@nuskha/contracts';
import type { ExplainerInput } from '@nuskha/agents';
import type { RxPreview, RxView } from '@/components/doctor/types';
import { isLang } from './speech';

export const rxInclude = {
  items: { orderBy: { id: 'asc' } },
  doctor: { select: { id: true, name: true, qualification: true, registrationNumber: true, signatureUrl: true } },
  case: {
    select: {
      id: true,
      status: true,
      consultMode: true,
      isFirstConsult: true,
      assignedDoctorId: true,
      sessionId: true,
      patient: { select: { id: true, name: true, preferredLanguage: true } },
    },
  },
} satisfies Prisma.PrescriptionInclude;

export type RxRecord = Prisma.PrescriptionGetPayload<{ include: typeof rxInclude }>;

/**
 * While DRAFT, Prescription.callScript holds editor metadata + the latest preview:
 *   { draft: { unclearItemIds, dropped, droppedAlternatives }, preview?: RxPreview }
 * On sign it is replaced by the final call script (A6 builds the call from it).
 */
export type DraftMeta = {
  draft: {
    unclearItemIds: string[];
    dropped: RxView['dropped'];
    droppedAlternatives: RxView['droppedAlternatives'];
  };
  preview?: RxPreview;
};

export function readMeta(rx: { status: string; callScript: Prisma.JsonValue }): DraftMeta {
  const empty: DraftMeta = { draft: { unclearItemIds: [], dropped: [], droppedAlternatives: [] } };
  if (rx.status !== 'DRAFT' || !rx.callScript || typeof rx.callScript !== 'object' || Array.isArray(rx.callScript)) return empty;
  const m = rx.callScript as Partial<DraftMeta>;
  return { draft: { ...empty.draft, ...(m.draft ?? {}) }, ...(m.preview ? { preview: m.preview } : {}) };
}

export const metaJson = (m: DraftMeta) => m as unknown as Prisma.InputJsonValue;

export function patientLang(rx: RxRecord): LangCode {
  return isLang(rx.case.patient.preferredLanguage) ? rx.case.patient.preferredLanguage : 'hi-IN';
}

export function currentHash(rx: RxRecord): string {
  return draftHash({
    items: rx.items,
    adviceEn: rx.adviceEn,
    dangerSigns: dangerList(rx.dangerSigns),
    followUpDays: rx.followUpDays,
    language: patientLang(rx),
  });
}

export function dangerList(v: Prisma.JsonValue | null): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

export function toRxView(rx: RxRecord): RxView {
  const meta = readMeta(rx);
  const mode = rx.case.consultMode as ConsultMode;
  const preview = meta.preview ?? null;
  return {
    id: rx.id,
    caseId: rx.caseId,
    status: rx.status,
    consultMode: mode,
    isFirstConsult: rx.case.isFirstConsult,
    provisionalDiagnosis: rx.provisionalDiagnosis,
    adviceEn: rx.adviceEn,
    followUpDays: rx.followUpDays,
    dangerSigns: dangerList(rx.dangerSigns),
    dictationText: rx.dictationText,
    dictationAudioUrl: rx.dictationAudioUrl,
    signedAt: rx.signedAt?.toISOString() ?? null,
    items: rx.items.map((i) => ({
      id: i.id,
      medicineGeneric: i.medicineGeneric,
      medicineBrand: i.medicineBrand,
      strength: i.strength,
      form: i.form,
      dose: i.dose,
      frequency: i.frequency,
      timing: (['BEFORE_FOOD', 'AFTER_FOOD', 'ANY'] as const).find((t) => t === i.timing) ?? 'ANY',
      durationDays: i.durationDays,
      instructionsEn: i.instructionsEn,
      allowedAlternatives: i.allowedAlternatives,
      category: i.category,
      confirmedByDoctor: i.confirmedByDoctor,
      unclear: meta.draft.unclearItemIds.includes(i.id),
      check: checkItem(i.category, mode, rx.case.isFirstConsult),
    })),
    dropped: meta.draft.dropped,
    droppedAlternatives: meta.draft.droppedAlternatives,
    preview,
    previewStale: rx.status === 'DRAFT' && !!preview && preview.hash !== currentHash(rx),
    doctor: {
      name: rx.doctor.name,
      qualification: rx.doctor.qualification,
      registrationNumber: rx.doctor.registrationNumber,
      hasSignature: !!rx.doctor.signatureUrl,
    },
    rulesVersion: PRESCRIBING_RULES.version,
    catalogVersion: MEDICINE_CATALOG.version,
  };
}

/** The prescription's own doctor, with live case access (R11). */
export async function authorizeRx(doctorId: string, prescriptionId: string): Promise<RxRecord | Response> {
  const rx = await prisma.prescription.findUnique({ where: { id: prescriptionId }, include: rxInclude });
  if (!rx) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  if (rx.doctorId !== doctorId) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  if (!(await canAccessCase(doctorId, rx.caseId))) {
    return NextResponse.json({ error: 'ACCESS_EXPIRED', reason: 'ACCESS_EXPIRED' }, { status: 403 });
  }
  return rx;
}

/** Only the assigned doctor with live access may write a prescription for a case. */
export async function authorizeCaseForRx(doctorId: string, caseId: string): Promise<Response | null> {
  const c = await prisma.case.findUnique({ where: { id: caseId }, select: { assignedDoctorId: true } });
  if (!c) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  if (!(await canAccessCase(doctorId, caseId))) {
    return NextResponse.json({ error: 'ACCESS_EXPIRED', reason: 'ACCESS_EXPIRED' }, { status: 403 });
  }
  if (c.assignedDoctorId !== doctorId) return NextResponse.json({ error: 'NOT_ASSIGNED_DOCTOR' }, { status: 403 });
  return null;
}

export function explainerInput(rx: RxRecord): ExplainerInput {
  const lang = patientLang(rx);
  return {
    language: lang,
    languageName: LANG_NAMES[lang],
    patientName: rx.case.patient.name.split(/\s+/)[0] ?? rx.case.patient.name,
    doctorName: rx.doctor.name,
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
      allowedAlternatives: i.allowedAlternatives,
      purposeEn: (matchMedicine(i.medicineBrand) ?? matchMedicine(i.medicineGeneric))?.medicine.purposeEn ?? null,
    })),
    adviceEn: rx.adviceEn,
    dangerSigns: dangerList(rx.dangerSigns),
    followUpDays: rx.followUpDays,
  };
}

/**
 * R1/R5: returns a catalog medicine name mentioned in `text` that is NOT part of this prescription
 * (its generics, brands and doctor-listed alternatives, plus every catalog alias of those medicines).
 */
export function unexpectedMedicineFinder(rx: RxRecord): (text: string) => string | null {
  const allowed = new Set<string>();
  for (const i of rx.items) {
    for (const n of [i.medicineGeneric, i.medicineBrand, ...i.allowedAlternatives]) {
      if (!n) continue;
      allowed.add(normaliseName(n));
      const m = matchMedicine(n);
      if (m) [m.medicine.generic, ...m.medicine.brands].forEach((x) => allowed.add(normaliseName(x)));
    }
  }
  const others = allMedicineNames().filter((n) => !allowed.has(normaliseName(n)));
  return (text: string) => others.find((n) => mentionedIn(text, n)) ?? null;
}
