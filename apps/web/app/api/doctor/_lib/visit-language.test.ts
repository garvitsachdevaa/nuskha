import { describe, expect, it } from 'vitest';
import { visitLanguage } from './visit-language';

describe('visitLanguage (which language the doctor\'s question and the prescription use)', () => {
  it('uses the language the patient chose at the booth for this visit, over their saved one', () => {
    expect(visitLanguage('hi-IN', 'te-IN')).toBe('hi-IN'); // saved Telugu, spoke Hindi today → Hindi
  });
  it('falls back to the saved language, then Hindi', () => {
    expect(visitLanguage(null, 'te-IN')).toBe('te-IN');
    expect(visitLanguage(undefined, 'xx-XX')).toBe('hi-IN');
    expect(visitLanguage('not-a-lang', 'ta-IN')).toBe('ta-IN');
  });
});
