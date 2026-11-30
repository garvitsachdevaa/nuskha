import { describe, expect, it } from 'vitest';
import { cToF, fToC, formatTempF } from './temperature';

describe('temperature units', () => {
  it('converts the common readings both ways without drift', () => {
    expect(cToF(37)).toBe(98.6);
    expect(cToF(38)).toBe(100.4);
    expect(fToC(98.6)).toBe(37);
    expect(fToC(100.4)).toBe(38);
    for (let f = 95; f <= 107; f = Math.round((f + 0.1) * 10) / 10) expect(cToF(fToC(f))).toBe(f);
  });
  it('formats a stored °C value in °F', () => {
    expect(formatTempF(38.6)).toBe('101.5 °F');
  });
});
