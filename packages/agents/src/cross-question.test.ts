import { describe, expect, it } from 'vitest';
import type { LlmProvider } from '@nuskha/providers';
import { buildCaseSources, crossQuestion, enforceCitations, type CaseSource } from './cross-question';

const sources: CaseSource[] = buildCaseSources({
  utterances: [
    { id: 'utt1', speaker: 'PATIENT', textOriginal: 'ఛాతీలో మంట', textEn: 'chest burning for 3 days after food', createdAt: '2026-11-29T10:42:00Z' },
    { id: 'utt2', speaker: 'AI', textOriginal: 'How long?', textEn: 'How long?', createdAt: '2026-11-29T10:41:00Z' },
  ],
  vitals: [{ id: 'vit1', bpSys: 138, bpDia: 88, pulse: 84, spo2: 98, tempC: 37.1, weightKg: null, capturedAt: '2026-11-29T10:45:00Z' }],
  reports: [{ id: 'rep1', docType: 'LAB', reportDate: '2025-11-02', aiSummary: { findings: ['LDL 162 (high)'] }, ocrText: null }],
  history: [{ id: 'his1', type: 'CONDITION', value: 'Hypertension', status: 'ACTIVE', source: 'PATIENT_STATEMENT' }],
});

/** An LLM that returns a fixed object (for post-validation tests). */
const fixed = (out: unknown): LlmProvider => ({ json: async ({ schema }) => schema.parse(out) });

describe('buildCaseSources', () => {
  it('uses DB ids, keeps only patient speech, and labels each source', () => {
    expect(sources.map((s) => [s.id, s.kind])).toEqual([
      ['utt1', 'patient_statement'],
      ['vit1', 'vitals'],
      ['rep1', 'report'],
      ['his1', 'history'],
    ]);
    expect(sources[0]!.label).toBe('Patient said at 10:42');
    expect(sources[1]!.text).toBe('BP 138/88, pulse 84, SpO2 98, temp 98.8 °F'); // shown in °F (stored as 37.1 °C)
  });
});

describe('cross-question (R8)', () => {
  it('keeps a grounded answer and replaces labels with our own', async () => {
    const r = await crossQuestion(
      { questionEn: 'What was the BP?', sources },
      fixed({ available: true, answer: 'BP was 138/88.', citations: [{ kind: 'vitals', ref: 'vit1', label: 'anything' }] }),
    );
    expect(r).toEqual({ available: true, answer: 'BP was 138/88.', citations: [{ kind: 'vitals', ref: 'vit1', label: 'Vitals 10:45' }] });
  });

  it('a citation to an unknown id → Not available', async () => {
    const r = await crossQuestion(
      { questionEn: 'Any diabetes?', sources },
      fixed({ available: true, answer: 'Yes, diabetic for 5 years.', citations: [{ kind: 'history', ref: 'made_up', label: 'x' }] }),
    );
    expect(r).toEqual({ available: false, answer: 'Not available', citations: [] });
  });

  it('a citation with the wrong kind → Not available', () => {
    const r = enforceCitations({ available: true, answer: 'x', citations: [{ kind: 'report', ref: 'vit1', label: 'x' }] }, sources);
    expect(r.available).toBe(false);
  });

  it('an "available" answer with no citations → Not available', () => {
    expect(enforceCitations({ available: true, answer: 'He is fine', citations: [] }, sources).available).toBe(false);
  });

  it('available=false always returns the standard Not available answer', () => {
    expect(enforceCitations({ available: false, answer: 'Probably GERD', citations: [] }, sources)).toEqual({
      available: false,
      answer: 'Not available',
      citations: [],
    });
  });

  it('no sources → Not available without calling the model', async () => {
    const never: LlmProvider = { json: async () => { throw new Error('should not be called'); } };
    expect((await crossQuestion({ questionEn: 'x', sources: [] }, never)).available).toBe(false);
  });

  it('works with LLM_PROVIDER=mock (fixture validates)', async () => {
    const prev = process.env.LLM_PROVIDER;
    process.env.LLM_PROVIDER = 'mock';
    try {
      const r = await crossQuestion({ questionEn: 'Any allergies?', sources });
      expect(r.available).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.LLM_PROVIDER;
      else process.env.LLM_PROVIDER = prev;
    }
  });
});
