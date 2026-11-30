import { describe, expect, it } from 'vitest';
import { LANG_META } from '@nuskha/i18n/lang-meta';
import { orderLanguages } from './order';

const ALL = Object.keys(LANG_META).length;

describe('orderLanguages', () => {
  it('puts suggestions first, in order, de-duplicated', () => {
    const r = orderLanguages({ suggested: ['te-IN', 'ur-IN', 'te-IN', 'xx'], variant: 'kiosk' });
    expect(r.suggested.map((m) => m.code)).toEqual(['te-IN', 'ur-IN']);
  });
  it('covers every language exactly once', () => {
    for (const variant of ['kiosk', 'patient', 'desktop'] as const) {
      const r = orderLanguages({ suggested: ['te-IN', 'hi-IN'], variant });
      const codes = [...r.suggested, ...r.rest].map((m) => m.code);
      expect(codes.length).toBe(ALL);
      expect(new Set(codes).size).toBe(ALL);
    }
  });
  it('kiosk orders the rest by speakers, others by English name', () => {
    const kiosk = orderLanguages({ suggested: [], variant: 'kiosk' }).rest;
    expect(kiosk[0]!.code).toBe('hi-IN');
    const patient = orderLanguages({ suggested: [], variant: 'patient' }).rest;
    expect(patient[0]!.englishName).toBe('Assamese');
  });
});
