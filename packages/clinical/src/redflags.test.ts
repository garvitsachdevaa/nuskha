import { describe, expect, it } from 'vitest';
import { evaluateRedFlags } from './redflags';

describe('evaluateRedFlags', () => {
  it('matches CP_RADIATE and CP_SWEAT on chest pain with arm radiation and sweating', () => {
    const flags = evaluateRedFlags('chest pain spreading to my left arm and sweating');
    const ids = flags.map((f) => f.ruleId);
    expect(ids).toContain('CP_RADIATE');
    expect(ids).toContain('CP_SWEAT');
  });

  it('respects negation: "chest burning after food, no sweating" does NOT trigger CP_SWEAT', () => {
    const flags = evaluateRedFlags('chest burning after food, no sweating');
    expect(flags.map((f) => f.ruleId)).not.toContain('CP_SWEAT');
  });

  it('triggers VITAL_SPO2 on spo2 = 89', () => {
    const flags = evaluateRedFlags('', { spo2: 89 });
    expect(flags.map((f) => f.ruleId)).toContain('VITAL_SPO2');
  });

  it('does NOT trigger VITAL_SPO2 on spo2 = 95', () => {
    const flags = evaluateRedFlags('', { spo2: 95 });
    expect(flags.map((f) => f.ruleId)).not.toContain('VITAL_SPO2');
  });

  it('triggers SELF_HARM with TELE_MANAS action', () => {
    const flags = evaluateRedFlags('sometimes I want to end my life');
    const sh = flags.find((f) => f.ruleId === 'SELF_HARM');
    expect(sh).toBeDefined();
    expect(sh?.action).toBe('TELE_MANAS');
  });

  it('triggers VITAL_BP only when either sys>=180 or dia>=120 (vitalsMode "any")', () => {
    expect(evaluateRedFlags('', { bpSys: 185, bpDia: 90 }).map((f) => f.ruleId)).toContain('VITAL_BP');
    expect(evaluateRedFlags('', { bpSys: 150, bpDia: 125 }).map((f) => f.ruleId)).toContain('VITAL_BP');
    expect(evaluateRedFlags('', { bpSys: 150, bpDia: 90 }).map((f) => f.ruleId)).not.toContain('VITAL_BP');
  });

  it('triggers FEVER_BLEED but not FEVER_NECK when fever + bleeding but no neck/confusion', () => {
    const ids = evaluateRedFlags('I have fever and bleeding from my gums').map((f) => f.ruleId);
    expect(ids).toContain('FEVER_BLEED');
    expect(ids).not.toContain('FEVER_NECK');
  });

  it('returns no flags on an empty text and no vitals', () => {
    expect(evaluateRedFlags('')).toEqual([]);
  });
});
