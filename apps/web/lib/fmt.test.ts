import { describe, expect, it } from 'vitest';
import { fmtDate, fmtDateTime, fmtHHMM, fmtRel, fmtTime } from './fmt';

const d = new Date('2026-11-30T03:05:00Z'); // 08:35 IST
// Devanagari, Bengali, Arabic-Indic (both), Ol Chiki, Tamil, Telugu, Gujarati, Gurmukhi, Kannada, Malayalam, Odia digits.
const NATIVE_DIGIT =
  /[०-९০-৯۰-۹٠-٩᱐-᱙௦-௯౦-౯૦-૯੦-੯೦-೯൦-൯୦-୯]/;

describe('fmt', () => {
  it.each(['te-IN', 'ur-IN', 'sat-IN', 'mr-IN', 'bn-IN', 'sd-IN', 'ks-IN', 'ne-IN'])('uses Latin digits for %s', (lang) => {
    for (const s of [fmtDate(d, lang), fmtTime(d, lang), fmtDateTime(d, lang), fmtHHMM('08:30', lang), fmtRel(d, new Date(d.getTime() + 3_600_000), lang)]) {
      expect(s).not.toMatch(NATIVE_DIGIT);
      expect(s).toMatch(/\d/);
    }
  });
  it('uses IST', () => {
    expect(fmtTime(d, 'en-IN')).toMatch(/8:35/);
  });
  it('falls back for unknown locales', () => {
    expect(() => fmtDate(d, 'xx-YY')).not.toThrow();
    expect(fmtDate(d, 'xx-YY')).toMatch(/2026/);
  });
});
