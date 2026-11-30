import { describe, expect, it } from 'vitest';
import type { LlmProvider } from '@nuskha/providers';
import { structureDictation } from './rx-structurer';
import { explainPrescription, templateExplanation, validateExplainer, type ExplainerInput } from './patient-explainer';

const fixed = (out: unknown): LlmProvider => ({ json: async ({ schema }) => schema.parse(out) });

const input: ExplainerInput = {
  language: 'te-IN',
  languageName: 'Telugu',
  patientName: 'Shubham',
  doctorName: 'Dr. S. Mehta',
  items: [
    {
      id: 'i1', medicineGeneric: 'Pantoprazole', medicineBrand: 'Pan', strength: '40 mg', form: 'tablet', dose: '1 tablet',
      frequency: '1-0-1', timing: 'BEFORE_FOOD', durationDays: 14, instructionsEn: null, allowedAlternatives: ['Pantocid'], purposeEn: 'acidity and gas',
    },
  ],
  adviceEn: 'Avoid oily food.',
  dangerSigns: ['Chest pain spreading to the arm'],
  followUpDays: 14,
};
// Pretend catalog: Pantoprazole/Pan/Pantocid allowed; Azithromycin is not in this prescription.
const unexpected = (t: string) => (/azithro/i.test(t) ? 'Azithromycin' : null);

describe('rx-structurer', () => {
  it('returns a zod-validated RxDraft (mock fixture)', async () => {
    const prev = process.env.LLM_PROVIDER;
    process.env.LLM_PROVIDER = 'mock';
    try {
      const d = await structureDictation('Pan 40 one tablet before breakfast for 14 days');
      expect(d.items[0]).toMatchObject({ medicineGeneric: 'Pantoprazole', frequency: '1-0-0', unclear: false });
    } finally {
      if (prev === undefined) delete process.env.LLM_PROVIDER;
      else process.env.LLM_PROVIDER = prev;
    }
  });
});

describe('patient-explainer validation (R1/R5)', () => {
  const good = {
    advicePatient: 'నూనె పదార్థాలు తినవద్దు.',
    items: [{ id: 'i1', instructionsPatient: 'Pantoprazole (acidity) ... Pan దొరకకపోతే Pantocid.' }], // R5: the allowed alternative is told
    dangerSignsPatient: ['...'],
    callSegments: [{ id: 'med_i1', text: 'Pantoprazole ...' }, { id: 'closing', text: 'ధన్యవాదాలు' }],
  };
  it('accepts output that covers exactly the prescription items', async () => {
    const r = await explainPrescription(input, unexpected, fixed(good));
    expect(r.output).not.toBeNull();
  });
  it('rejects a missing or extra item', () => {
    expect(validateExplainer({ ...good, items: [] }, ['i1'], unexpected)).toEqual({ ok: false, reason: 'ITEM_IDS_MISMATCH' });
    expect(validateExplainer({ ...good, items: [...good.items, { id: 'x', instructionsPatient: '' }] }, ['i1'], unexpected).ok).toBe(false);
  });
  it('rejects a medicine that is not in the prescription, anywhere in the text', async () => {
    const r = await explainPrescription(input, unexpected, fixed({ ...good, callSegments: [...good.callSegments, { id: 'advice', text: 'Also take Azithromycin' }] }));
    expect(r).toEqual({ output: null, reason: 'UNEXPECTED_MEDICINE:Azithromycin' });
  });
  it('rejects unknown segment ids', () => {
    expect(validateExplainer({ ...good, callSegments: [{ id: 'diagnosis', text: 'x' }, { id: 'closing', text: 'y' }] }, ['i1'], unexpected).ok).toBe(false);
  });
  it('the mock fixture fails validation (no item ids) so callers fall back to the template', async () => {
    const prev = process.env.LLM_PROVIDER;
    process.env.LLM_PROVIDER = 'mock';
    try {
      expect((await explainPrescription(input, unexpected)).output).toBeNull();
    } finally {
      if (prev === undefined) delete process.env.LLM_PROVIDER;
      else process.env.LLM_PROVIDER = prev;
    }
  });
});

describe('templateExplanation (no keys)', () => {
  it('builds dosing text from the fields only and passes validation', () => {
    const t = templateExplanation(input);
    expect(t.items[0]!.instructionsPatient).toBe(
      'Pantoprazole (Pan) [for acidity and gas]: take 1 tablet, twice a day, in the morning and at night, before food, for 14 days.',
    );
    expect(t.callSegments.map((s) => s.id)).toEqual(['condition', 'med_i1', 'alternatives', 'advice', 'danger', 'closing']);
    expect(t.callSegments.find((s) => s.id === 'alternatives')!.text).toBe('If Pan is not available, you may take Pantocid instead.');
    expect(validateExplainer(t, ['i1'], unexpected)).toEqual({ ok: true });
  });
  it('never says "no need to visit"', () => {
    const all = JSON.stringify(templateExplanation(input)).toLowerCase();
    expect(all).not.toMatch(/no need (to|for) (visit|a doctor|doctor)/);
  });
});

describe('patient explanation: script and alternatives checks', () => {
  const none = () => null;
  const base = {
    advicePatient: '',
    items: [{ id: 'i1', instructionsPatient: 'Pan (ఆమ్లత్వం) 40 mg టాబ్లెట్ ఉదయం వేసుకోండి. Pan దొరకకపోతే Pantocid వేసుకోండి.' }],
    dangerSignsPatient: [],
    callSegments: [{ id: 'closing', text: 'ధన్యవాదాలు.' }],
  };
  const input = { language: 'te-IN', items: [{ allowedAlternatives: ['Pantocid'] }] } as unknown as Parameters<typeof validateExplainer>[3];
  it('accepts Telugu with English medicine names', () => {
    expect(validateExplainer(base, ['i1'], none, input)).toEqual({ ok: true });
  });
  it('rejects a Hindi word inside Telugu', () => {
    const mixed = { ...base, items: [{ id: 'i1', instructionsPatient: 'अगर Pan దొరకకపోతే Pantocid వేసుకోండి.' }] };
    expect(validateExplainer(mixed, ['i1'], none, input)).toEqual({ ok: false, reason: 'MIXED_SCRIPT:अ' });
  });
  it('rejects an explanation that leaves out an allowed alternative (R5)', () => {
    const missing = { ...base, items: [{ id: 'i1', instructionsPatient: 'Pan (ఆమ్లత్వం) 40 mg టాబ్లెట్ ఉదయం వేసుకోండి.' }] };
    expect(validateExplainer(missing, ['i1'], none, input)).toEqual({ ok: false, reason: 'MISSING_ALTERNATIVE:Pantocid' });
  });
});
