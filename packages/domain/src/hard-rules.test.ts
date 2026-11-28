// A9: hard-rule tests for Abhinav's areas (R1, R5, R7, R8, R10, R14 + zero-key). R4 needs a DB: see
// hard-rules.db.test.ts and apps/web/app/rx/_lib/print-access.test.ts.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RxDraftSchema } from '@nuskha/contracts';
import { KEY_FEATURES, KeyNotSetError } from '@nuskha/providers';
import {
  crossQuestion,
  explainPrescription,
  structureDictation,
  templateExplanation,
  validateExplainer,
  type ExplainerInput,
} from '@nuskha/agents';
import { checkItem, guardDictatedDraft, unexpectedMedicineFinder } from './prescribing';
import {
  buildAccessRequestSteps,
  buildDoctorQuestionSteps,
  buildRxExplainSteps,
  CALL_PHRASES,
  type Step,
} from './calls';
import { buildCheckinSteps, buildReminderSteps, checkinDangers, FOLLOWUP_PHRASES } from './followup';

const PROVIDER_VARS = ['STT_PROVIDER', 'TTS_PROVIDER', 'TRANSLATE_PROVIDER', 'LLM_PROVIDER', 'OCR_PROVIDER', 'TELEPHONY_PROVIDER'];
let saved: Record<string, string | undefined>;
beforeEach(() => {
  saved = Object.fromEntries([...Object.keys(KEY_FEATURES), ...PROVIDER_VARS].map((k) => [k, process.env[k]]));
});
afterEach(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
const noKeys = () => {
  for (const k of [...Object.keys(KEY_FEATURES), ...PROVIDER_VARS]) delete process.env[k];
};
const silent = async () => '';

const rx = [
  { id: 'i1', medicineGeneric: 'Pantoprazole', medicineBrand: 'Pan', allowedAlternatives: ['Pantocid'] },
  { id: 'i2', medicineGeneric: 'Paracetamol', medicineBrand: 'Dolo', allowedAlternatives: [] as string[] },
];
const explainerInput: ExplainerInput = {
  language: 'te-IN',
  languageName: 'Telugu',
  patientName: 'Shubham',
  doctorName: 'Dr. S. Mehta',
  items: [
    { id: 'i1', medicineGeneric: 'Pantoprazole', medicineBrand: 'Pan', strength: '40 mg', form: 'tablet', dose: '1 tablet', frequency: '1-0-0', timing: 'BEFORE_FOOD', durationDays: 14, instructionsEn: null, allowedAlternatives: ['Pantocid'], purposeEn: 'acidity and gas' },
    { id: 'i2', medicineGeneric: 'Paracetamol', medicineBrand: 'Dolo', strength: '650 mg', form: 'tablet', dose: '1 tablet', frequency: '1-0-1', timing: 'AFTER_FOOD', durationDays: 3, instructionsEn: null, allowedAlternatives: [], purposeEn: 'fever and pain' },
  ],
  adviceEn: 'Avoid oily food.',
  dangerSigns: ['Chest pain spreading to the arm'],
  followUpDays: 7,
};

describe('R1: AI never prescribes (structurer output ⊆ dictated medicines)', () => {
  it('a medicine the model adds is dropped by the guard', async () => {
    process.env.LLM_PROVIDER = 'mock'; // mock structurer always returns Pan 40 + Pantocid
    const draft = await structureDictation('Dolo 650 one tablet twice daily for 3 days');
    const g = guardDictatedDraft(draft, 'Dolo 650 one tablet twice daily for 3 days');
    expect(g.items).toEqual([]);
    expect(g.dropped.map((d) => d.name)).toEqual(['Pan']);
  });
  it('a fake extra item is dropped while the dictated one stays', () => {
    const draft = RxDraftSchema.parse({
      items: [
        { medicineGeneric: 'Paracetamol', medicineBrand: 'Dolo', dose: '1 tablet', frequency: '1-0-1', timing: 'AFTER_FOOD', durationDays: 3 },
        { medicineGeneric: 'Azithromycin', medicineBrand: 'Azee', dose: '1 tablet', frequency: '1-0-0', timing: 'ANY', durationDays: 5 },
      ],
    });
    const g = guardDictatedDraft(draft, 'Dolo 650 twice a day for three days');
    expect(g.items.map((i) => i.medicineGeneric)).toEqual(['Paracetamol']);
    expect(g.dropped).toEqual([{ name: 'Azee', reason: 'NOT_IN_DICTATION' }]);
  });
});

describe('R5: patient-facing text names only the signed medicines and doctor-listed alternatives', () => {
  const finder = unexpectedMedicineFinder(rx);
  it('the finder allows the prescription (incl. brand aliases and alternatives) and catches anything else', () => {
    expect(finder('Take Pantoprazole (Pan). If not available, Pantocid. Dolo for fever.')).toBeNull();
    expect(finder('Also take Azithromycin daily')).toBe('Azithromycin');
    expect(finder('If Pan is not available take Omez')).toBe('Omez');
    expect(finder('ఇది దొరకకపోతే Pantocid వేసుకోండి')).toBeNull(); // the alternative, not "antacid"
  });
  it('explainer output that mentions another medicine is rejected (callers fall back to the template)', async () => {
    const bad = {
      advicePatient: 'x',
      items: [{ id: 'i1', instructionsPatient: 'Pantoprazole' }, { id: 'i2', instructionsPatient: 'Paracetamol, or Omez' }],
      dangerSignsPatient: [],
      callSegments: [{ id: 'closing', text: 'bye' }],
    };
    expect(validateExplainer(bad, ['i1', 'i2'], finder)).toEqual({ ok: false, reason: 'UNEXPECTED_MEDICINE:Omez' });
    const r = await explainPrescription(explainerInput, finder, { json: async ({ schema }) => schema.parse(bad) });
    expect(r.output).toBeNull();
  });
  it('the template and the explanation call script contain no other medicine', async () => {
    const t = templateExplanation(explainerInput);
    for (const s of [t.advicePatient, ...t.items.map((i) => i.instructionsPatient), ...t.callSegments.map((c) => c.text)]) expect(finder(s)).toBeNull();
    const steps = await buildRxExplainSteps(
      {
        language: 'en-IN', patientFirstName: 'Shubham', doctorName: 'Dr. S. Mehta', segments: t.callSegments, segmentsEn: {},
        items: explainerInput.items.map((i) => ({ id: i.id, generic: i.medicineGeneric, frequency: i.frequency, durationDays: i.durationDays, description: i.medicineGeneric })),
      },
      silent,
    );
    for (const s of steps.flatMap((x) => x.say)) expect(finder(s.text)).toBeNull();
  });
});

describe('R7: follow-ups never say "no need to visit"; worse/danger → revisit/emergency', () => {
  const NO_NEED = /no need|not need|don'?t need|need not|ज़रूरत नहीं|जरूरत नहीं|అవసరం లేదు|தேவையில்லை/i;
  it('no phrase table in any language says it', () => {
    const texts: string[] = [];
    for (const p of Object.values(FOLLOWUP_PHRASES)) texts.push(...Object.values(p).flatMap((v) => (typeof v === 'string' ? [v] : typeof v === 'function' ? [String((v as (a: string, b?: string, c?: string) => string)('X', 'Y', 'Z'))] : Object.values(v as Record<string, string>))));
    for (const p of Object.values(CALL_PHRASES)) texts.push(...Object.values(p).map((v) => (typeof v === 'function' ? (v as (a: string, b: string) => string)('X', 'Y') : v)));
    texts.push(...templateExplanation(explainerInput).callSegments.map((s) => s.text));
    expect(texts.length).toBeGreaterThan(80);
    for (const t of texts) expect(t).not.toMatch(NO_NEED);
  });
  it('SAME/WORSE go to a revisit, DANGER to 108 with a doctor alert, in every language', async () => {
    for (const language of ['en-IN', 'hi-IN', 'te-IN', 'ta-IN']) {
      const steps = await buildCheckinSteps({ language, patientFirstName: 'S', doctorName: 'Dr. X', boothName: 'B', missedDoses: false }, silent);
      const feeling = steps.find((s) => s.id === 'feeling')!;
      expect(feeling.on).toMatchObject({ SAME: 'revisit', WORSE: 'revisit', DANGER: 'danger' });
      expect(steps.find((s) => s.id === 'danger')!.say[0]!.textEn ?? steps.find((s) => s.id === 'danger')!.say[0]!.text).toMatch(/108/);
    }
  });
  it('danger words or Dev red-flag rules in a check-in answer → DANGER', () => {
    expect(checkinDangers('', 'chest pain spreading to my left arm')).toEqual(expect.arrayContaining([expect.stringMatching(/CP_RADIATE/)]));
    expect(checkinDangers('నాకు ఛాతీ నొప్పి', '')).toContain('ఛాతీ నొప్పి');
    expect(checkinDangers('', 'I feel much better')).toEqual([]);
  });
});

describe('R10: prescribing rules by consult mode', () => {
  it('LIST_A in an ASYNC first consult is blocked; allowed after switching to VIDEO', () => {
    expect(checkItem('LIST_A', 'ASYNC', true).ok).toBe(false);
    expect(checkItem('LIST_A', 'VIDEO', true).ok).toBe(true);
    expect(checkItem('PROHIBITED', 'VIDEO', false).ok).toBe(false);
  });
});

describe('R14: every call script starts with the AI disclosure', () => {
  const disclosesFirst = (steps: Step[]) => {
    expect(steps[0]!.id).toBe('disclose');
    expect(steps[0]!.say[0]!.textEn ?? steps[0]!.say[0]!.text).toMatch(/automated assistant/);
  };
  it('RX_EXPLAIN, DOCTOR_QUESTION, CONSENT, REMINDER and CHECKIN (incl. non-English)', async () => {
    const t = templateExplanation(explainerInput);
    disclosesFirst(await buildRxExplainSteps({ language: 'te-IN', patientFirstName: 'S', doctorName: 'Dr. X', segments: t.callSegments, segmentsEn: {}, items: [] }, silent));
    disclosesFirst(await buildDoctorQuestionSteps({ language: 'hi-IN', patientFirstName: 'S', doctorName: 'Dr. X', question: 'q' }, silent));
    disclosesFirst(await buildAccessRequestSteps({ language: 'ta-IN', patientFirstName: 'S', doctorName: 'Dr. X' }, silent));
    disclosesFirst(await buildReminderSteps({ language: 'te-IN', patientFirstName: 'S', medicines: [{ generic: 'Pantoprazole', purpose: null, timing: 'BEFORE_FOOD' }] }, silent));
    disclosesFirst(await buildCheckinSteps({ language: 'hi-IN', patientFirstName: 'S', doctorName: 'Dr. X', boothName: 'B', missedDoses: false }, silent));
  });
});

describe('Zero-key (providers auto, no keys)', () => {
  it('AI features raise KeyNotSetError (→ 503 KEY_NOT_SET), never crash', async () => {
    noKeys();
    await expect(crossQuestion({ questionEn: 'BP?', sources: [{ id: 'v1', kind: 'vitals', label: 'Vitals', text: 'BP 138/88' }] })).rejects.toBeInstanceOf(KeyNotSetError);
    await expect(structureDictation('Pan 40 daily')).rejects.toBeInstanceOf(KeyNotSetError);
  });
  it('manual prescriptions still get a full English explanation, and calls work as captions only', async () => {
    noKeys();
    const t = templateExplanation(explainerInput);
    expect(t.items[1]!.instructionsPatient).toMatch(/^Paracetamol \(Dolo\)/);
    const steps = await buildRxExplainSteps(
      { language: 'en-IN', patientFirstName: 'S', doctorName: 'Dr. X', segments: t.callSegments, segmentsEn: {}, items: [{ id: 'i2', generic: 'Paracetamol', frequency: '1-0-1', durationDays: 3, description: 'x' }] },
      silent,
    );
    const segs = steps.flatMap((s) => s.say);
    expect(segs.length).toBeGreaterThan(5);
    expect(segs.every((s) => s.audioUrl === '' && s.text.length > 0)).toBe(true);
  });
});
