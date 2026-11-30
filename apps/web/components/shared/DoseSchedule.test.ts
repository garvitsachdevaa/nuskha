import { describe, expect, it } from 'vitest';
import { parseFrequency } from './dose';

describe('parseFrequency', () => {
  it('parses morning-afternoon-night counts', () => {
    expect(parseFrequency('1-0-2')).toEqual([1, 0, 2]);
    expect(parseFrequency('0.5-0-0.5')).toEqual([0.5, 0, 0.5]);
  });
  it('returns zeros for bad input instead of guessing', () => {
    expect(parseFrequency('twice daily')).toEqual([0, 0, 0]);
    expect(parseFrequency('1-1')).toEqual([0, 0, 0]);
    expect(parseFrequency('')).toEqual([0, 0, 0]);
  });
});
