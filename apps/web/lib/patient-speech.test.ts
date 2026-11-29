import { describe, expect, it } from 'vitest';
import { historySpeech, type SpeechVisit } from './patient-speech';

const t = (key: string, vars: Record<string, string | number> = {}) =>
  `${key}${Object.keys(vars).length ? JSON.stringify(vars) : ''}`;
const fmt = (d: Date) => d.toISOString().slice(0, 10);

const unsigned: SpeechVisit = { date: new Date('2026-11-30T10:00:00Z'), prescription: null };
const signed: SpeechVisit = {
  date: new Date('2026-11-29T10:00:00Z'),
  prescription: {
    items: [{ medicineGeneric: 'Pantoprazole', instructions: 'Before breakfast' }],
    advice: 'Avoid spicy food',
    dangerSigns: ['Vomiting blood'],
    followUpDays: 7,
  },
};

describe('historySpeech', () => {
  it('reads the latest SIGNED visit, not the newest unsigned one', () => {
    const s = historySpeech([unsigned, signed], t, fmt);
    expect(s).toContain('2026-11-29');
    expect(s).toContain('Pantoprazole');
  });
  it('always includes danger signs, read before the advice', () => {
    const s = historySpeech([signed], t, fmt);
    expect(s).toContain('patient.history.dangerSigns');
    expect(s).toContain('Vomiting blood');
    expect(s.indexOf('Vomiting blood')).toBeLessThan(s.indexOf('Avoid spicy food'));
  });
  it('says "waiting" when nothing is signed', () => {
    expect(historySpeech([unsigned], t, fmt)).toContain('patient.history.waiting');
  });
});
