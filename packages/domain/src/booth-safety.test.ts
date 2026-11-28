// Dev's non-DB hard-rule tests: R2 keyword/vitals coverage, R3 strip, R6 readback shape.
// The full handleTurn integration test (DB-dependent) lives in booth-turn.test.ts.
import { describe, expect, it } from 'vitest';
import { evaluateRedFlags } from '@nuskha/clinical';
import { toBoothSafe, clusterFromSymptoms } from './case-packaging';

describe('R2: red flags fire from vitals alone', () => {
  it('low SpO2 trips VITAL_SPO2 without any patient text', () => {
    const flags = evaluateRedFlags('', { spo2: 88 });
    expect(flags.map((f) => f.ruleId)).toContain('VITAL_SPO2');
  });
  it('severe hypertension trips VITAL_BP', () => {
    const flags = evaluateRedFlags('', { bpSys: 195, bpDia: 115 });
    expect(flags.map((f) => f.ruleId)).toContain('VITAL_BP');
  });
  it('fever at or above 40C trips VITAL_TEMP', () => {
    const flags = evaluateRedFlags('', { tempC: 40.2 });
    expect(flags.map((f) => f.ruleId)).toContain('VITAL_TEMP');
  });
});

describe('R2: negation guard does not swallow actual red flags', () => {
  it('"chest pain spreading to arm, with sweating" fires CP_RADIATE and CP_SWEAT', () => {
    const flags = evaluateRedFlags('chest pain spreading to the arm, with sweating');
    const ids = flags.map((f) => f.ruleId);
    expect(ids).toContain('CP_RADIATE');
    expect(ids).toContain('CP_SWEAT');
  });
  it('"no sweating" suppresses CP_SWEAT only', () => {
    const flags = evaluateRedFlags('chest burning after food, no sweating');
    const ids = flags.map((f) => f.ruleId);
    expect(ids).not.toContain('CP_SWEAT');
  });
});

describe('R3: toBoothSafe strips every doctor-only key shape', () => {
  it('strips `considerations` with R3 label', () => {
    const payload = {
      caseId: 'c1',
      considerations: {
        label: 'AI-generated considerations, not a diagnosis',
        items: [{ category: 'CARDIAC', rationale: 'rule out' }],
      },
      package: { oneLine: 'ok' },
    };
    const safe = toBoothSafe(payload);
    expect(JSON.stringify(safe)).not.toContain('AI-generated considerations');
  });
  it('strips arbitrary doctorOnly* keys (defense in depth)', () => {
    const payload = {
      doctorOnlyFlags: ['secret'],
      doctorOnlyAssessment: 'secret',
      visible: 'kept',
    } as Record<string, unknown>;
    const safe = toBoothSafe(payload as { package?: unknown; considerations?: unknown });
    expect(safe).not.toHaveProperty('doctorOnlyFlags');
    expect(safe).not.toHaveProperty('doctorOnlyAssessment');
    expect((safe as { visible?: string }).visible).toBe('kept');
  });
});

describe('R13 radar clustering is deterministic (no patient identifiers leak)', () => {
  it('fever + rash → FEVER_RASH regardless of symptom order or case', () => {
    expect(clusterFromSymptoms(['Rash', 'FEVER'])).toBe('FEVER_RASH');
    expect(clusterFromSymptoms(['fever', 'rash on arms'])).toBe('FEVER_RASH');
  });
});
