// All 22 scheduled languages: reviewed tables first, else machine-translated English templates (placeholders
// protected), else English. Never breaks a call.
import { afterEach, describe, expect, it } from 'vitest';
import { registerTranslate } from '@nuskha/providers';
import {
  buildCheckinSteps,
  buildRxExplainSteps,
  callPhrases,
  CALL_PHRASES,
  EN_CALL_TEMPLATES,
  EN_FOLLOWUP_TEMPLATES,
  followupPhrases,
  translateTemplates,
} from './index';

const prev = { t: process.env.TRANSLATE_PROVIDER, o: process.env.OPENAI_API_KEY, s: process.env.SARVAM_API_KEY };
afterEach(() => {
  for (const [k, v] of [['TRANSLATE_PROVIDER', prev.t], ['OPENAI_API_KEY', prev.o], ['SARVAM_API_KEY', prev.s]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

// Test translators: one that keeps placeholders, one that drops them (simulates a bad translation).
registerTranslate('test-keep', () => ({ translate: async (t, { to }) => `«${to}» ${t}` }));
registerTranslate('test-drop', () => ({ translate: async (t, { to }) => `«${to}» ${t.replace(/\[\[\d+\]\]/g, '')}` }));
registerTranslate('test-fail', () => ({ translate: async () => { throw new Error('language not supported'); } }));

describe('22 languages: call phrases', () => {
  it('a language without a reviewed table (Bengali) gets translated phrases with names filled in', async () => {
    process.env.TRANSLATE_PROVIDER = 'test-keep';
    const P = await callPhrases('bn-IN');
    expect(P.disclose('Shubham', 'Dr. Mehta')).toBe("«bn-IN» Namaste Shubham. This is Nuskha's automated assistant, calling on behalf of Dr. Mehta. This call is recorded.");
    expect(P.teachback('Pantoprazole')).toContain('Pantoprazole');
    expect(P.goodbye).toBe('«bn-IN» Thank you. Take care. Goodbye.');
  });
  it('reviewed tables (en/hi/te/ta) are used as-is, never machine-translated', async () => {
    process.env.TRANSLATE_PROVIDER = 'test-keep';
    expect(await callPhrases('te-IN')).toBe(CALL_PHRASES['te-IN']);
    expect((await callPhrases('en-IN')).goodbye).toBe(EN_CALL_TEMPLATES.goodbye);
  });
  it('a translation that loses a placeholder falls back to English for that phrase only', async () => {
    process.env.TRANSLATE_PROVIDER = 'test-drop';
    const P = await callPhrases('gu-IN');
    expect(P.disclose('Shubham', 'Dr. Mehta')).toBe("Namaste Shubham. This is Nuskha's automated assistant, calling on behalf of Dr. Mehta. This call is recorded.");
    expect(P.goodbye).toBe('«gu-IN» Thank you. Take care. Goodbye.'); // no placeholders → translated
  });
  it('no key or a provider error → English, call still builds (R14 disclosure first)', async () => {
    process.env.TRANSLATE_PROVIDER = 'auto';
    delete process.env.OPENAI_API_KEY;
    delete process.env.SARVAM_API_KEY;
    expect((await callPhrases('sat-IN')).goodbye).toBe(EN_CALL_TEMPLATES.goodbye);
    process.env.TRANSLATE_PROVIDER = 'test-fail';
    const steps = await buildRxExplainSteps({ language: 'mni-IN', patientFirstName: 'S', doctorName: 'Dr. X', segments: [{ id: 'closing', text: 'x' }], segmentsEn: {}, items: [] }, async () => '');
    expect(steps[0]!.id).toBe('disclose');
    expect(steps[0]!.say[0]!.text).toMatch(/automated assistant/);
  });
  it('translateTemplates reports whether anything was translated', async () => {
    process.env.TRANSLATE_PROVIDER = 'test-keep';
    expect((await translateTemplates({ a: 'Hello {name}' }, 'ml-IN', 't1')).translated).toBe(true);
    expect((await translateTemplates({ a: 'Hello' }, 'en-IN', 't1')).translated).toBe(false);
  });
});

describe('22 languages: follow-up phrases', () => {
  it('translated reminder/check-in phrases keep the medicine names and booth', async () => {
    process.env.TRANSLATE_PROVIDER = 'test-keep';
    const P = await followupPhrases('mr-IN');
    expect(P.reminder('Shubham', 'Pantoprazole, Paracetamol', P.timing.BEFORE_FOOD)).toContain('Pantoprazole, Paracetamol');
    expect(P.booked('AAM Kothapalli')).toContain('AAM Kothapalli');
    expect(P.danger).toContain('108');
    const steps = await buildCheckinSteps({ language: 'mr-IN', patientFirstName: 'S', doctorName: 'Dr. X', boothName: 'B', missedDoses: false }, async () => '');
    expect(steps.find((s) => s.id === 'feeling')!.say[0]!.text).toMatch(/^«mr-IN»/);
    expect(steps.find((s) => s.id === 'feeling')!.say[0]!.textEn).toBe(EN_FOLLOWUP_TEMPLATES.howFeeling); // English caption kept
  });
});
