// Resolves a citation chip to the record it points at (pure; unit-tested).
import type { Citation, CaseView, HistoryView, ReportView, UtteranceView, VitalsView } from './types';
import { formatTempF } from '@nuskha/clinical/temperature';

export type ResolvedSource =
  | { kind: 'patient_statement'; citation: Citation; utterance: UtteranceView }
  | { kind: 'report'; citation: Citation; report: ReportView }
  | { kind: 'vitals'; citation: Citation; vitals: VitalsView }
  | { kind: 'history'; citation: Citation; item: HistoryView }
  | { kind: 'missing'; citation: Citation };

export function resolveCitation(
  view: Pick<CaseView, 'utterances' | 'reports' | 'vitals' | 'history'>,
  citation: Citation,
): ResolvedSource {
  switch (citation.kind) {
    case 'patient_statement': {
      const utterance = view.utterances.find((u) => u.id === citation.ref);
      return utterance ? { kind: 'patient_statement', citation, utterance } : { kind: 'missing', citation };
    }
    case 'report': {
      const report = view.reports.find((r) => r.id === citation.ref);
      return report ? { kind: 'report', citation, report } : { kind: 'missing', citation };
    }
    case 'vitals': {
      const vitals = view.vitals.find((v) => v.id === citation.ref);
      return vitals ? { kind: 'vitals', citation, vitals } : { kind: 'missing', citation };
    }
    case 'history': {
      const item = view.history.find((h) => h.id === citation.ref);
      return item ? { kind: 'history', citation, item } : { kind: 'missing', citation };
    }
  }
}

export function formatVitals(v: VitalsView): string {
  const parts: string[] = [];
  if (v.bpSys != null && v.bpDia != null) parts.push(`BP ${v.bpSys}/${v.bpDia}`);
  if (v.pulse != null) parts.push(`pulse ${v.pulse}`);
  if (v.spo2 != null) parts.push(`SpO₂ ${v.spo2}%`);
  if (v.tempC != null) parts.push(formatTempF(v.tempC));
  if (v.weightKg != null) parts.push(`${v.weightKg} kg`);
  return parts.join(' · ') || 'No readings';
}

/** Report AI summaries are free-form JSON (Dev's report reader); flatten to readable lines. */
export function summaryLines(summary: unknown): string[] {
  if (summary == null) return [];
  if (typeof summary === 'string') return [summary];
  if (Array.isArray(summary)) return summary.flatMap(summaryLines);
  if (typeof summary === 'object') {
    return Object.entries(summary as Record<string, unknown>).flatMap(([k, v]) =>
      typeof v === 'string' || typeof v === 'number' ? [`${k}: ${v}`] : summaryLines(v),
    );
  }
  return [String(summary)];
}
