import { describe, expect, it } from 'vitest';
import {
  ageBand,
  clusterFromSymptoms,
  isoWeek,
  toBoothSafe,
  verifyCitations,
} from './case-packaging';

describe('clusterFromSymptoms', () => {
  it('maps fever + rash to FEVER_RASH', () => {
    expect(clusterFromSymptoms(['fever', 'rash'])).toBe('FEVER_RASH');
  });
  it('maps fever + bleeding to FEVER_BLEEDING', () => {
    expect(clusterFromSymptoms(['fever', 'nose bleed'])).toBe('FEVER_BLEEDING');
  });
  it('maps fever alone to FEVER', () => {
    expect(clusterFromSymptoms(['fever'])).toBe('FEVER');
  });
  it('maps loose motions to DIARRHOEA', () => {
    expect(clusterFromSymptoms(['loose motions', 'body pain'])).toBe('DIARRHOEA');
  });
  it('maps cough to COUGH', () => {
    expect(clusterFromSymptoms(['cough'])).toBe('COUGH');
  });
  it('maps yellow eyes to JAUNDICE', () => {
    expect(clusterFromSymptoms(['yellow eyes'])).toBe('JAUNDICE');
  });
  it('defaults to OTHER', () => {
    expect(clusterFromSymptoms(['back pain'])).toBe('OTHER');
  });
});

describe('ageBand', () => {
  it('handles the usual bands', () => {
    expect(ageBand(2)).toBe('0-4');
    expect(ageBand(10)).toBe('5-14');
    expect(ageBand(25)).toBe('15-29');
    expect(ageBand(40)).toBe('30-44');
    expect(ageBand(50)).toBe('45-59');
    expect(ageBand(72)).toBe('60+');
  });
  it('returns unknown for null / undefined', () => {
    expect(ageBand(null)).toBe('unknown');
    expect(ageBand(undefined)).toBe('unknown');
  });
});

describe('isoWeek', () => {
  it('returns a YYYY-Wnn string', () => {
    expect(isoWeek(new Date('2026-11-29T00:00:00Z'))).toMatch(/^2026-W\d{2}$/);
  });
});

describe('toBoothSafe (R3)', () => {
  it('strips considerations from any case-shaped object', () => {
    const c = {
      id: 'x',
      package: { oneLine: 'ok' },
      considerations: { label: 'AI-generated considerations, not a diagnosis', items: [] },
    };
    const safe = toBoothSafe(c);
    expect(safe).not.toHaveProperty('considerations');
    expect(safe.package).toBeDefined();
  });
  it('also strips any doctorOnly* key', () => {
    const c: Record<string, unknown> = {
      id: 'x',
      doctorOnlyNotes: 'secret',
      doctorOnlyAssessment: 'secret',
      package: {},
    };
    const safe = toBoothSafe(c as { package?: unknown; considerations?: unknown });
    expect(safe).not.toHaveProperty('doctorOnlyNotes');
    expect(safe).not.toHaveProperty('doctorOnlyAssessment');
  });
});

describe('verifyCitations', () => {
  it('drops facts whose citation refs are not in the allowed set', async () => {
    const known = new Set(['utt-1']);
    const pkg = {
      oneLine: 'ok',
      highlights: [
        {
          severity: 'INFO' as const,
          text: 'bogus',
          citations: [{ kind: 'patient_statement' as const, ref: 'ghost', label: 'nope' }],
        },
        {
          severity: 'INFO' as const,
          text: 'real',
          citations: [{ kind: 'patient_statement' as const, ref: 'utt-1', label: 'ok' }],
        },
      ],
      sections: {
        symptoms: [
          {
            text: 'real sym',
            citations: [{ kind: 'patient_statement' as const, ref: 'utt-1', label: 'ok' }],
          },
          {
            text: 'bad sym',
            citations: [{ kind: 'patient_statement' as const, ref: 'ghost', label: 'no' }],
          },
        ],
        history: [],
        medicines: [],
        allergies: [],
        vitals: [],
        reports: [],
      },
      specialty: { name: 'General Medicine', confidence: 0.6 },
    };
    const cleaned = await verifyCitations(pkg, known);
    expect(cleaned.highlights).toHaveLength(1);
    expect(cleaned.highlights[0]!.text).toBe('real');
    expect(cleaned.sections.symptoms).toHaveLength(1);
    expect(cleaned.sections.symptoms[0]!.text).toBe('real sym');
  });
});
