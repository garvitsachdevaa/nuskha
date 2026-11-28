import { prisma } from '@nuskha/db';
import type { CasePackage, Citation, DoctorOnlyConsiderations } from '@nuskha/contracts';
import { specialtyFor } from '@nuskha/clinical';
import { buildCasePackage, type CaseSummaryInput } from '@nuskha/agents';
import { readContext, type BoothContext } from './booth-context';

/** Doctor-only label required by R3. */
const DOCTOR_ONLY_LABEL = 'AI-generated considerations, not a diagnosis' as const;

export type RadarCluster =
  | 'FEVER_RASH'
  | 'FEVER_BLEEDING'
  | 'FEVER'
  | 'DIARRHOEA'
  | 'COUGH'
  | 'JAUNDICE'
  | 'OTHER';

/** Rule-first clustering per the guide (D8). The radar agent can refine later. */
export function clusterFromSymptoms(symptoms: string[]): RadarCluster {
  const s = symptoms.map((x) => x.toLowerCase()).join(' ');
  const fever = /fever|temperature/.test(s);
  const rash = /rash|red spots?/.test(s);
  const bleeding = /bleed|blood from gums|nose bleed/.test(s);
  if (fever && rash) return 'FEVER_RASH';
  if (fever && bleeding) return 'FEVER_BLEEDING';
  if (fever) return 'FEVER';
  if (/loose motions|diarrhoea|diarrhea/.test(s)) return 'DIARRHOEA';
  if (/cough/.test(s)) return 'COUGH';
  if (/yellow eyes|jaundice/.test(s)) return 'JAUNDICE';
  return 'OTHER';
}

export function ageBand(age: number | null | undefined): string {
  if (age === null || age === undefined) return 'unknown';
  if (age < 5) return '0-4';
  if (age < 15) return '5-14';
  if (age < 30) return '15-29';
  if (age < 45) return '30-44';
  if (age < 60) return '45-59';
  return '60+';
}

export function isoWeek(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const DAY = 86_400_000;
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / DAY + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * Record a de-identified radar event. No patient id, no phone, no name.
 * Garvit's G8 may replace the body with a richer helper; the DB write stays the same.
 */
export async function recordRadarEvent(input: {
  boothId: string;
  cluster: RadarCluster;
  age: number | null | undefined;
  sex: 'MALE' | 'FEMALE' | 'OTHER' | null | undefined;
}): Promise<void> {
  const booth = await prisma.booth.findUnique({
    where: { id: input.boothId },
    select: { state: true, district: true, block: true, villageCode: true },
  });
  if (!booth) return;
  await prisma.radarEvent.create({
    data: {
      state: booth.state,
      district: booth.district,
      block: booth.block,
      villageCode: booth.villageCode,
      cluster: input.cluster,
      ageBand: ageBand(input.age ?? null),
      sex: input.sex ?? 'OTHER',
      week: isoWeek(new Date()),
    },
  });
}

/**
 * Strip doctor-only data (R3) before any booth / patient / telephony response touches a Case.
 * Use this on every booth API response that includes case-shaped data.
 */
export function toBoothSafe<T extends { considerations?: unknown; package?: unknown }>(c: T): Omit<T, 'considerations'> {
  // Also drop `_internal*` or `doctorOnly*` keys if any sneak in later.
  const copy = { ...c } as Record<string, unknown>;
  delete copy.considerations;
  for (const k of Object.keys(copy)) {
    if (k.toLowerCase().startsWith('doctoronly')) delete copy[k];
  }
  return copy as Omit<T, 'considerations'>;
}

/**
 * Drop any Fact / Highlight whose citations don't point to real DB ids. Guarantees the
 * doctor never sees a fact citing a dead ref (R8 adjacency).
 */
export async function verifyCitations(
  pkg: CasePackage,
  known: Set<string>,
): Promise<CasePackage> {
  const keep = (fact: { citations: Citation[] }) =>
    fact.citations.some((c) => known.has(c.ref));
  return {
    ...pkg,
    highlights: pkg.highlights.filter(keep),
    sections: {
      symptoms: pkg.sections.symptoms.filter(keep),
      history: pkg.sections.history.filter(keep),
      medicines: pkg.sections.medicines.filter(keep),
      allergies: pkg.sections.allergies.filter(keep),
      vitals: pkg.sections.vitals.filter(keep),
      reports: pkg.sections.reports.filter(keep),
    },
  };
}

export type BuildPackageResult = {
  pkg: CasePackage;
  considerations: DoctorOnlyConsiderations;
  specialty: string;
  urgency: 'EMERGENCY' | 'PRIORITY' | 'ROUTINE';
  cluster: RadarCluster;
};

/**
 * Pull everything we have on this session, ask the case-summary agent for a package,
 * verify every citation against the DB, and return a packaged case ready to persist.
 * Does NOT write the Case itself — callers do that (the submit route).
 */
export async function buildCaseBundle(sessionId: string): Promise<BuildPackageResult | null> {
  const session = await prisma.boothSession.findUnique({
    where: { id: sessionId },
    include: {
      patient: { include: { history: true } },
      utterances: { orderBy: { createdAt: 'asc' } },
      vitals: { orderBy: { capturedAt: 'desc' } },
      reports: true,
    },
  });
  if (!session || !session.patient) return null;
  const ctx: BoothContext = readContext(session.context);

  // allowedCites: refs the LLM is allowed to cite. Collect by Prisma id.
  const allowedCites: CaseSummaryInput['allowedCites'] = [];
  for (const u of session.utterances) {
    if (u.speaker === 'PATIENT' && u.textEn) {
      allowedCites.push({
        kind: 'patient_statement',
        ref: u.id,
        label: `Patient said: "${u.textEn.slice(0, 100)}"`,
      });
    }
  }
  for (const v of session.vitals) {
    const bits = [
      v.bpSys && v.bpDia ? `BP ${v.bpSys}/${v.bpDia}` : null,
      v.pulse ? `pulse ${v.pulse}` : null,
      v.spo2 ? `SpO2 ${v.spo2}%` : null,
      v.tempC ? `${v.tempC}°C` : null,
    ].filter(Boolean);
    allowedCites.push({
      kind: 'vitals',
      ref: v.id,
      label: bits.join(' · ') || 'vitals',
    });
  }
  for (const r of session.reports) {
    allowedCites.push({ kind: 'report', ref: r.id, label: `${r.docType} report ${r.reportDate ?? ''}`.trim() });
  }
  for (const h of session.patient.history) {
    allowedCites.push({
      kind: 'history',
      ref: h.id,
      label: `${h.type}: ${h.value}`,
    });
  }

  const summaryInput: CaseSummaryInput = {
    sessionId,
    patient: {
      ...(session.patient.name ? { name: session.patient.name } : {}),
      age: session.patient.age,
      sex: session.patient.sex,
      preferredLanguage: session.patient.preferredLanguage,
    },
    symptomJson: ctx.symptomJson ?? { symptoms: [], associated: [], negatives: [] },
    history: session.patient.history.map((h) => ({
      id: h.id,
      type: h.type,
      value: h.value,
      status: h.status,
    })),
    vitals: session.vitals.map((v) => ({
      id: v.id,
      bpSys: v.bpSys,
      bpDia: v.bpDia,
      pulse: v.pulse,
      spo2: v.spo2,
      tempC: v.tempC,
      weightKg: v.weightKg,
    })),
    reports: session.reports.map((r) => {
      const s = r.aiSummary as { findings?: string[]; abnormal?: string[]; medicines?: string[] } | null;
      return {
        id: r.id,
        docType: r.docType,
        findings: s?.findings ?? [],
        abnormal: s?.abnormal ?? [],
        medicines: s?.medicines ?? [],
      };
    }),
    flags: ctx.flags.map((f) => ({ ruleId: f.ruleId, label: f.label })),
    categories: ctx.categories ?? [],
    allowedCites,
  };

  const raw = await buildCasePackage(summaryInput);
  const known = new Set(allowedCites.map((c) => c.ref));
  const pkg = await verifyCitations(raw, known);

  const specialty =
    pkg.specialty.confidence < 0.6
      ? specialtyFor('GENERAL')
      : pkg.specialty.name || specialtyFor(ctx.categories?.[0]);

  // Urgency heuristic: IMPORTANT highlight about cardiac/hypertension → PRIORITY; else ROUTINE.
  // (EMERGENCY path is handled by handleTurn/vitals route with enterEmergency.)
  const important = pkg.highlights.some(
    (h) =>
      h.severity === 'IMPORTANT' &&
      /heart|cardiac|hypertens|chest|bp/i.test(h.text),
  );
  const urgency: 'EMERGENCY' | 'PRIORITY' | 'ROUTINE' = important ? 'PRIORITY' : 'ROUTINE';

  const considerations: DoctorOnlyConsiderations = {
    label: DOCTOR_ONLY_LABEL,
    items: (ctx.categories ?? []).map((cat) => ({
      category: cat,
      rationale: `Identified during intake from patient's symptoms.`,
    })),
  };

  const symptomNames = [
    ...((ctx.symptomJson?.symptoms ?? []).map((s) => s.name)),
    ...(ctx.symptomJson?.associated ?? []),
  ];
  const cluster = clusterFromSymptoms(symptomNames);

  return { pkg, considerations, specialty, urgency, cluster };
}
