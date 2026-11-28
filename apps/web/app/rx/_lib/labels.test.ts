import { describe, expect, it } from 'vitest';
import { EN, doseCount, labelsFor, slotsOf } from './labels';

describe('print labels and dosing icons', () => {
  it('maps frequency to morning/afternoon/night slots', () => {
    expect(slotsOf('1-0-1')).toEqual([true, false, true]);
    expect(slotsOf('0-0-1')).toEqual([false, false, true]);
  });
  it('reads the tablet count from the dose', () => {
    expect(doseCount('1 tablet')).toBe('1');
    expect(doseCount('½ tablet')).toBe('½');
    expect(doseCount('2 puffs')).toBe('2');
    expect(doseCount('as directed')).toBeNull();
  });
  it('has patient-language labels for Hindi, Telugu and Tamil, none for English', () => {
    for (const l of ['hi-IN', 'te-IN', 'ta-IN']) {
      const L = labelsFor(l)!;
      expect(Object.keys(L).sort()).toEqual(Object.keys(EN).sort());
      expect(L.followUp(7)).toContain('7');
    }
    expect(labelsFor('en-IN')).toBeNull();
  });
  it('never tells the patient they need not come back (R7)', () => {
    for (const L of [EN, labelsFor('hi-IN')!, labelsFor('te-IN')!]) expect(L.followUp(3).toLowerCase()).not.toMatch(/no need/);
  });
});
