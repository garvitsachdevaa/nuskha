import { describe, expect, it } from 'vitest';
import { resolveCitation, summaryLines, formatVitals } from './citations';
import { accessStateFrom } from '../../app/api/doctor/_lib/access-state';
import type { CaseView } from './types';

const view: Pick<CaseView, 'utterances' | 'reports' | 'vitals' | 'history'> = {
  utterances: [
    { id: 'u1', speaker: 'PATIENT', language: 'te-IN', textOriginal: 'ఛాతీలో మంట', textEn: 'chest burning', audioUrl: null, createdAt: '2026-11-29T10:00:00Z' },
  ],
  reports: [
    { id: 'r1', fileUrl: '/api/files/reports/a.png', docType: 'LAB', reportDate: null, uploadedAt: '2026-11-29T10:00:00Z', aiSummary: { title: 'Lipid', findings: ['LDL 162'] }, fromThisVisit: true },
  ],
  vitals: [
    { id: 'v1', bpSys: 138, bpDia: 88, pulse: 84, spo2: 98, tempC: null, weightKg: null, source: 'MANUAL', capturedAt: '2026-11-29T10:00:00Z' },
  ],
  history: [
    { id: 'h1', type: 'CONDITION', value: 'Hypertension', status: 'ACTIVE', source: 'REPORT', sourceRef: 'r1', confirmedByPatient: false, recordedAt: '2026-11-29T10:00:00Z' },
  ],
};

describe('resolveCitation', () => {
  it('resolves each citation kind to its record', () => {
    expect(resolveCitation(view, { kind: 'patient_statement', ref: 'u1', label: 'x' })).toMatchObject({ kind: 'patient_statement', utterance: { textEn: 'chest burning' } });
    expect(resolveCitation(view, { kind: 'report', ref: 'r1', label: 'x' })).toMatchObject({ kind: 'report', report: { id: 'r1' } });
    expect(resolveCitation(view, { kind: 'vitals', ref: 'v1', label: 'x' })).toMatchObject({ kind: 'vitals' });
    expect(resolveCitation(view, { kind: 'history', ref: 'h1', label: 'x' })).toMatchObject({ kind: 'history', item: { value: 'Hypertension' } });
  });

  it('reports a missing source instead of guessing', () => {
    expect(resolveCitation(view, { kind: 'report', ref: 'nope', label: 'x' }).kind).toBe('missing');
    expect(resolveCitation(view, { kind: 'patient_statement', ref: 'r1', label: 'x' }).kind).toBe('missing'); // wrong kind
  });
});

describe('display helpers', () => {
  it('formats vitals and flattens report summaries', () => {
    expect(formatVitals(view.vitals[0]!)).toBe('BP 138/88 · pulse 84 · SpO₂ 98%');
    expect(summaryLines({ title: 'Lipid', findings: ['LDL 162'] })).toEqual(['title: Lipid', 'LDL 162']);
    expect(summaryLines(null)).toEqual([]);
  });
});

describe('accessStateFrom (R11 time-bound access)', () => {
  const now = new Date('2026-11-29T12:00:00Z');
  const h = (hours: number) => new Date(now.getTime() + hours * 3_600_000);

  it('is ACTIVE with a live grant', () => {
    expect(accessStateFrom([{ expiresAt: h(5), revokedAt: null }], now, 30).state).toBe('ACTIVE');
  });
  it('honours the grace period, then expires', () => {
    expect(accessStateFrom([{ expiresAt: h(-0.25), revokedAt: null }], now, 30).state).toBe('ACTIVE');
    expect(accessStateFrom([{ expiresAt: h(-1), revokedAt: null }], now, 30).state).toBe('EXPIRED');
  });
  it('ignores revoked grants and reports NONE without any grant', () => {
    expect(accessStateFrom([{ expiresAt: h(5), revokedAt: h(-1) }], now, 30).state).toBe('NONE');
    expect(accessStateFrom([], now, 30).state).toBe('NONE');
  });
  it('uses the latest non-revoked grant', () => {
    const s = accessStateFrom([{ expiresAt: h(-3), revokedAt: null }, { expiresAt: h(2), revokedAt: null }], now, 30);
    expect(s).toEqual({ state: 'ACTIVE', expiresAt: h(2) });
  });
});
