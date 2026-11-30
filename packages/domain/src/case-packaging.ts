import { prisma } from '@nuskha/db';
import type { CasePackage, Citation, DoctorOnlyConsiderations } from '@nuskha/contracts';
import { cToF, specialtyFor } from '@nuskha/clinical';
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

// recordRadarEvent lives in ./radar.ts (Garvit, G8) — same DB write (area from the booth, no patient id),
// plus cluster validation and the consent check. The submit route imports it from @nuskha/domain.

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
      v.tempC ? `${cToF(v.tempC)} °F` : null,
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
    ...(ctx.intake?.points.length ? { confirmedPoints: ctx.intake.points } : {}),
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
      tempF: v.tempC != null ? cToF(v.tempC) : null,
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

  // The case must reach a doctor even if the summary agent fails (bad JSON, no key, outage): then the
  // summary is built straight from the confirmed points, history, vitals and reports, each cited.
  const fallback = fallbackPackage(session, ctx, allowedCites);
  const known = new Set(allowedCites.map((c) => c.ref));
  let pkg: CasePackage;
  try {
    pkg = await verifyCitations(await buildCasePackage(summaryInput), known);
    // Keep the patient's own symptoms if the agent's all cited refs that don't exist.
    if (!pkg.sections.symptoms.length && fallback.sections.symptoms.length) {
      pkg = { ...pkg, sections: { ...pkg.sections, symptoms: fallback.sections.symptoms } };
    }
  } catch (e) {
    console.warn('[case-packaging] summary agent failed, using the direct summary:', e instanceof Error ? e.message.slice(0, 200) : e);
    pkg = fallback;
  }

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

type SessionForPackage = {
  patient: { age: number; sex: string; history: { id: string; type: string; value: string }[] } | null;
  utterances: { id: string; speaker: string; textEn: string | null }[];
  vitals: { id: string; bpSys: number | null; bpDia: number | null; pulse: number | null; spo2: number | null; tempC: number | null; weightKg: number | null }[];
  reports: { id: string; docType: string; aiSummary: unknown }[];
};

/**
 * A plain, fully cited summary without the AI: the patient's confirmed points (or what they said),
 * long-term history, the latest vitals (°F) and report findings. Used when the summary agent fails.
 */
export function fallbackPackage(
  session: SessionForPackage,
  ctx: BoothContext,
  allowedCites: CaseSummaryInput['allowedCites'],
): CasePackage {
  const cite = (ref: string | undefined) => allowedCites.find((c) => c.ref === ref);
  const said = session.utterances.filter((u) => u.speaker === 'PATIENT' && u.textEn);
  const story = cite(ctx.intake?.storyUtteranceId) ?? cite(said[0]?.id);
  const facts = (texts: string[], c: Citation | undefined) => (c ? texts.filter(Boolean).map((text) => ({ text, citations: [c] })) : []);

  const points = ctx.intake?.points?.length
    ? ctx.intake.points
    : (ctx.symptomJson?.symptoms ?? []).map((x) => x.name).filter(Boolean);
  const symptoms = points.length ? facts(points, story) : said.slice(0, 4).flatMap((u) => facts([u.textEn!], cite(u.id)));

  const hist = (type: string) =>
    (session.patient?.history ?? []).filter((h) => h.type === type).flatMap((h) => facts([h.value], cite(h.id)));

  const v = session.vitals[0];
  const vCite = cite(v?.id);
  const vitalsText = v
    ? [
        v.bpSys && v.bpDia ? `BP ${v.bpSys}/${v.bpDia}` : null,
        v.pulse ? `pulse ${v.pulse}` : null,
        v.spo2 ? `SpO₂ ${v.spo2}%` : null,
        v.tempC ? `${cToF(v.tempC)} °F` : null,
        v.weightKg ? `${v.weightKg} kg` : null,
      ].filter(Boolean).join(' · ')
    : '';

  const reports = session.reports.flatMap((r) => {
    const f = (r.aiSummary as { findings?: string[] } | null)?.findings ?? [];
    return f.length ? facts([`${r.docType}: ${f.join(', ')}`], cite(r.id)) : [];
  });

  const highlights: CasePackage['highlights'] = [];
  for (const f of ctx.flags) if (story) highlights.push({ severity: 'CRITICAL', text: f.label, citations: [story] });
  if (v && vCite) {
    if (v.tempC != null && cToF(v.tempC) >= 100.4) highlights.push({ severity: 'IMPORTANT', text: `Temperature ${cToF(v.tempC)} °F`, citations: [vCite] });
    if (v.spo2 != null && v.spo2 < 94) highlights.push({ severity: 'IMPORTANT', text: `SpO₂ ${v.spo2}%`, citations: [vCite] });
    if ((v.bpSys ?? 0) >= 140 || (v.bpDia ?? 0) >= 90) highlights.push({ severity: 'IMPORTANT', text: `BP ${v.bpSys}/${v.bpDia}`, citations: [vCite] });
  }

  const age = session.patient?.age;
  const who = session.patient?.sex === 'MALE' ? (age !== undefined && age < 15 ? 'boy' : 'man') : session.patient?.sex === 'FEMALE' ? (age !== undefined && age < 15 ? 'girl' : 'woman') : 'person';
  const main = points[0] ?? said[0]?.textEn ?? 'a health problem';
  return {
    oneLine: `${age !== undefined ? `${age}-year-old ` : ''}${who}: ${main}.`.replace(/\.\.$/, '.'),
    highlights: highlights.slice(0, 4),
    sections: {
      symptoms,
      history: hist('CONDITION'),
      medicines: hist('MEDICATION'),
      allergies: hist('ALLERGY'),
      vitals: vitalsText && vCite ? [{ text: vitalsText, citations: [vCite] }] : [],
      reports,
    },
    specialty: { name: specialtyFor(ctx.categories?.[0]), confidence: 0.5 },
  };
}
