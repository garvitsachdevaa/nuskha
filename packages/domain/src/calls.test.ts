import { describe, expect, it } from 'vitest';
import {
  buildAccessRequestSteps,
  buildDoctorQuestionSteps,
  buildRxExplainSteps,
  CALL_PHRASES,
  classifyDigit,
  classifySpeech,
  nextStepId,
  teachbackTarget,
  walk,
  type Outcome,
  type Step,
} from './calls';

const speak = async (text: string) => `/api/files/tts/${text.length}.wav`;
const rxInput = {
  language: 'te-IN',
  patientFirstName: 'Shubham',
  doctorName: 'Dr. S. Mehta',
  segments: [
    { id: 'condition', text: 'condition-te' },
    { id: 'med_a', text: 'med-a-te' },
    { id: 'med_b', text: 'med-b-te' },
    { id: 'alternatives', text: 'alts-te' },
    { id: 'advice', text: 'advice-te' },
    { id: 'danger', text: 'danger-te' },
    { id: 'closing', text: 'closing-te' },
  ],
  segmentsEn: { med_a: 'Paracetamol ...' },
  items: [
    { id: 'a', generic: 'Paracetamol', frequency: '1-0-1', durationDays: 3, description: 'Paracetamol 1-0-1' },
    { id: 'b', generic: 'Pantoprazole', frequency: '1-0-0', durationDays: 14, description: 'Pantoprazole 1-0-0' },
  ],
};

/** Follow a script with a sequence of answers; returns the ids of every step visited. */
function run(steps: Step[], answers: Outcome[]): string[] {
  const visited: string[] = [];
  let i = 0;
  let turn = walk(steps, i);
  visited.push(...turn.stepIds);
  for (const a of answers) {
    if (!turn.gatherStep) break;
    const next = a === 'STOP' ? 'stopped' : nextStepId(turn.gatherStep, a);
    i = steps.findIndex((s) => s.id === next);
    turn = walk(steps, i);
    visited.push(...turn.stepIds);
  }
  return visited;
}

describe('RX_EXPLAIN script', () => {
  it('starts with the AI disclosure in the patient language (R14), then explains every medicine', async () => {
    const steps = await buildRxExplainSteps(rxInput, speak);
    expect(steps[0]!.id).toBe('disclose');
    expect(steps[0]!.say[0]!.text).toBe(CALL_PHRASES['te-IN']!.disclose('Shubham', 'Dr. S. Mehta'));
    expect(steps[0]!.say[0]!.textEn).toContain("Nuskha's automated assistant");
    expect(walk(steps, 0).stepIds).toEqual(['disclose', 'condition', 'med_a', 'med_b', 'alternatives', 'advice', 'danger', 'repeat']);
    expect(steps.every((s) => s.say.every((x) => x.audioUrl.startsWith('/api/files/tts/')))).toBe(true);
  });

  it('no effect runs in the first turn (effects only run when the patient answers)', async () => {
    const steps = await buildRxExplainSteps(rxInput, speak);
    expect(walk(steps, 0).stepIds.some((id) => steps.find((s) => s.id === id)!.effect)).toBe(false);
  });

  it('REPEAT goes back to the start of the explanation', async () => {
    const steps = await buildRxExplainSteps(rxInput, speak);
    expect(run(steps, ['REPEAT']).filter((id) => id === 'condition')).toHaveLength(2);
  });

  it('teach-back: correct → praise → opt-in yes → reminders → goodbye', async () => {
    const steps = await buildRxExplainSteps(rxInput, speak);
    expect(run(steps, ['DEFAULT', 'CORRECT', 'YES'])).toEqual([
      'disclose', 'condition', 'med_a', 'med_b', 'alternatives', 'advice', 'danger', 'repeat',
      'teachback', 'praise', 'optin', 'optin_yes', 'goodbye',
    ]);
  });

  it('teach-back: wrong twice → re-explain → flag for a human callback', async () => {
    const steps = await buildRxExplainSteps(rxInput, speak);
    const v = run(steps, ['DEFAULT', 'WRONG', 'UNCLEAR', 'NO']);
    expect(v).toContain('reexplain');
    expect(v).toContain('teachback_flag');
    expect(steps.find((s) => s.id === 'teachback_flag')!.effect).toBe('TEACHBACK_FAILED');
    expect(v.at(-1)).toBe('goodbye');
  });

  it('re-explains the most complex medicine (most doses per day)', async () => {
    expect(teachbackTarget(rxInput.items)!.id).toBe('a');
    const steps = await buildRxExplainSteps(rxInput, speak);
    expect(steps.find((s) => s.id === 'reexplain')!.say.map((s) => s.text)).toContain('med-a-te');
    expect(steps.find((s) => s.id === 'teachback')!.say[0]!.text).toContain('Paracetamol');
  });

  it('"stop calls" at any gather → stopped + STOP_CALLS', async () => {
    const steps = await buildRxExplainSteps(rxInput, speak);
    expect(run(steps, ['STOP']).at(-1)).toBe('stopped');
    expect(steps.find((s) => s.id === 'stopped')).toMatchObject({ effect: 'STOP_CALLS', end: true });
  });

  it('falls back to English phrases for unknown languages', async () => {
    const steps = await buildRxExplainSteps({ ...rxInput, language: 'xx-XX' }, speak);
    expect(steps[0]!.say[0]!.text).toContain("Nuskha's automated assistant");
  });
});

describe('every script starts with the disclosure (R14)', () => {
  it('DOCTOR_QUESTION and CONSENT too', async () => {
    const dq = await buildDoctorQuestionSteps({ language: 'hi-IN', patientFirstName: 'S', doctorName: 'Dr. X', question: 'क्या दर्द हाथ तक जाता है?' }, speak);
    const ac = await buildAccessRequestSteps({ language: 'te-IN', patientFirstName: 'S', doctorName: 'Dr. X' }, speak);
    for (const steps of [dq, ac]) {
      expect(steps[0]!.id).toBe('disclose');
      expect(steps[0]!.say[0]!.textEn).toMatch(/automated assistant/);
    }
    expect(dq.find((s) => s.id === 'question')).toMatchObject({ effect: 'SAVE_DOCTOR_ANSWER', gather: { expect: 'FREE' } });
    expect(ac.find((s) => s.id === 'allowed')!.effect).toBe('ACCESS_ALLOW');
    expect(nextStepId(ac.find((s) => s.id === 'ask')!, 'UNCLEAR')).toBe('denied'); // unclear never grants access
  });
});

describe('answer classification', () => {
  it('keypad', () => {
    expect(classifyDigit('YES_NO', '1')).toBe('YES');
    expect(classifyDigit('YES_NO', '2')).toBe('NO');
    expect(classifyDigit('REPEAT_OR_NEXT', '1')).toBe('REPEAT');
    expect(classifyDigit('REPEAT_OR_NEXT', '2')).toBe('DEFAULT');
    expect(classifyDigit('TEACHBACK', '1')).toBe('UNCLEAR');
  });
  it('speech in English and Indian languages', () => {
    expect(classifySpeech('YES_NO', ['హా అవును', 'yes'])).toBe('YES');
    expect(classifySpeech('YES_NO', ['नहीं', 'no'])).toBe('NO');
    expect(classifySpeech('REPEAT_OR_NEXT', ['మళ్ళీ చెప్పండి'])).toBe('REPEAT');
    expect(classifySpeech('TAKEN', ['ले ली', 'I took it'])).toBe('YES');
    expect(classifySpeech('YES_NO', ['hmm maybe'])).toBe('UNCLEAR');
  });
  it('"stop calls" wins at any gather', () => {
    expect(classifySpeech('YES_NO', ['please stop calls'])).toBe('STOP');
    expect(classifySpeech('REPEAT_OR_NEXT', ['కాల్స్ ఆపండి'])).toBe('STOP');
  });
});
