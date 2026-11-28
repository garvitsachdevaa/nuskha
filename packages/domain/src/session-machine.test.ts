import { describe, expect, it } from 'vitest';
import { assertTransition, canTransition, type State } from './session-machine';

describe('canTransition', () => {
  it('allows the happy path', () => {
    const chain: State[] = [
      'IDLE',
      'LANGUAGE_SELECT',
      'CONSENT',
      'IDENTIFY',
      'CHIEF_COMPLAINT',
      'REDFLAG_CHECK',
      'ADAPTIVE_QUESTIONS',
      'VITALS',
      'REPORT_UPLOAD',
      'CONFIRMATION',
      'CASE_SUBMITTED',
      'WAITING_FOR_DOCTOR',
      'RX_READY',
      'FOLLOWUP_OPT_IN',
      'END',
    ];
    for (let i = 0; i < chain.length - 1; i++) {
      expect(canTransition(chain[i]!, chain[i + 1]!)).toBe(true);
    }
  });

  it('allows CONSENT → END (patient refuses)', () => {
    expect(canTransition('CONSENT', 'END')).toBe(true);
  });

  it('allows WAITING_FOR_DOCTOR ↔ LIVE_CONSULT', () => {
    expect(canTransition('WAITING_FOR_DOCTOR', 'LIVE_CONSULT')).toBe(true);
    expect(canTransition('LIVE_CONSULT', 'WAITING_FOR_DOCTOR')).toBe(true);
    expect(canTransition('LIVE_CONSULT', 'RX_READY')).toBe(true);
  });

  it('rejects illegal transitions', () => {
    expect(canTransition('IDLE', 'VITALS')).toBe(false);
    expect(canTransition('VITALS', 'CHIEF_COMPLAINT')).toBe(false);
    expect(canTransition('END', 'LANGUAGE_SELECT')).toBe(false);
  });

  it('allows EMERGENCY from every non-terminal state (R2)', () => {
    const states: State[] = [
      'IDLE',
      'LANGUAGE_SELECT',
      'CONSENT',
      'IDENTIFY',
      'CHIEF_COMPLAINT',
      'REDFLAG_CHECK',
      'ADAPTIVE_QUESTIONS',
      'VITALS',
      'REPORT_UPLOAD',
      'CONFIRMATION',
      'CASE_SUBMITTED',
      'WAITING_FOR_DOCTOR',
      'LIVE_CONSULT',
      'RX_READY',
      'FOLLOWUP_OPT_IN',
    ];
    for (const s of states) expect(canTransition(s, 'EMERGENCY')).toBe(true);
    expect(canTransition('END', 'EMERGENCY')).toBe(false);
  });

  it('assertTransition throws on an illegal move', () => {
    expect(() => assertTransition('IDLE', 'VITALS')).toThrow(/Illegal transition/);
    expect(() => assertTransition('LANGUAGE_SELECT', 'CONSENT')).not.toThrow();
  });
});
