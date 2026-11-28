import { describe, expect, it } from 'vitest';
import type { RxDraft } from '@nuskha/contracts';
import { checkItem, draftHash, guardDictatedDraft, matchMedicine, mentionedIn, MEDICINE_CATALOG, normaliseName } from './prescribing';

describe('checkItem (R10, conservative defaults)', () => {
  it('blocks a LIST_A medicine in an ASYNC first consult and allows it on VIDEO', () => {
    expect(checkItem('LIST_A', 'ASYNC', true)).toEqual({ ok: false, reason: 'NEEDS_VIDEO_OR_FOLLOWUP', suggestMode: 'VIDEO' });
    expect(checkItem('LIST_A', 'VIDEO', true)).toEqual({ ok: true });
  });
  it('allows LIST_O everywhere, LIST_B only in follow-ups', () => {
    for (const mode of ['ASYNC', 'LIVE_AUDIO', 'VIDEO'] as const) expect(checkItem('LIST_O', mode, true).ok).toBe(true);
    expect(checkItem('LIST_B', 'VIDEO', true).ok).toBe(false);
    expect(checkItem('LIST_B', 'ASYNC', false).ok).toBe(true);
  });
  it('never allows PROHIBITED and rejects unknown medicines', () => {
    expect(checkItem('PROHIBITED', 'VIDEO', false)).toEqual({ ok: false, reason: 'NOT_ALLOWED_IN_TELECONSULT' });
    expect(checkItem(null, 'VIDEO', false)).toEqual({ ok: false, reason: 'UNKNOWN_MEDICINE' });
    expect(checkItem('LIST_Z', 'VIDEO', false).ok).toBe(false);
  });
});

describe('medicine catalog', () => {
  it('has ~60 entries marked as demo/to-verify', () => {
    expect(MEDICINE_CATALOG.medicines.length).toBeGreaterThanOrEqual(55);
    expect(MEDICINE_CATALOG.version).toMatch(/TO-VERIFY/);
  });
  it('matches brand → generic, generic, and small misspellings', () => {
    expect(matchMedicine('Pan 40')?.medicine.generic).toBe('Pantoprazole');
    expect(matchMedicine('Pan 40')?.matchedBrand).toBe('Pan');
    expect(matchMedicine('pantoprazol')?.medicine.generic).toBe('Pantoprazole');
    expect(matchMedicine('Dolo 650')?.medicine.generic).toBe('Paracetamol');
    expect(matchMedicine('Electral')?.medicine.category).toBe('LIST_O');
  });
  it('does not fuzzy-match short names loosely or invent matches', () => {
    expect(matchMedicine('pain')).toBeNull();
    expect(matchMedicine('Zyloprimxx')).toBeNull();
  });
  it('normalises strengths, forms and punctuation', () => {
    expect(normaliseName('Tab. Pan-40 mg')).toBe('pan');
  });
});

describe('guardDictatedDraft (R1/R5)', () => {
  const transcript = 'Pan 40 ek tablet subah khane se pehle 14 din. Agar Pan na mile to Pantocid de dena. Dolo 650 bukhar ho to.';
  const item = (o: Partial<RxDraft['items'][number]>): RxDraft['items'][number] => ({
    medicineGeneric: 'Pantoprazole', medicineBrand: 'Pan', strength: '40 mg', form: 'tablet', dose: '1 tablet',
    frequency: '1-0-0', timing: 'BEFORE_FOOD', durationDays: 14, instructionsEn: null, allowedAlternatives: [], unclear: false, ...o,
  });

  it('keeps dictated medicines, maps to the catalog and keeps said alternatives', () => {
    const r = guardDictatedDraft({ items: [item({ allowedAlternatives: ['Pantocid'] })], dangerSigns: [] }, transcript);
    expect(r.dropped).toEqual([]);
    expect(r.items[0]).toMatchObject({ medicineGeneric: 'Pantoprazole', category: 'LIST_A', allowedAlternatives: ['Pantocid'], unclear: false });
  });

  it('drops a medicine the doctor never said (AI never adds medicines)', () => {
    const r = guardDictatedDraft({ items: [item({}), item({ medicineGeneric: 'Azithromycin', medicineBrand: 'Azee' })], dangerSigns: [] }, transcript);
    expect(r.items.map((i) => i.medicineGeneric)).toEqual(['Pantoprazole']);
    expect(r.dropped).toEqual([{ name: 'Azee', reason: 'NOT_IN_DICTATION' }]);
  });

  it('drops alternatives that were not said', () => {
    const r = guardDictatedDraft({ items: [item({ allowedAlternatives: ['Pantocid', 'Omez'] })], dangerSigns: [] }, transcript);
    expect(r.items[0]!.allowedAlternatives).toEqual(['Pantocid']);
    expect(r.droppedAlternatives).toEqual([{ medicine: 'Pantoprazole', alternative: 'Omez', reason: 'NOT_IN_DICTATION' }]);
  });

  it('flags a said-but-unknown medicine as unclear', () => {
    const r = guardDictatedDraft({ items: [item({ medicineGeneric: 'Zorbatil', medicineBrand: null })], dangerSigns: [] }, 'Zorbatil one daily');
    expect(r.items[0]).toMatchObject({ unclear: true, category: null });
  });

  it('mentionedIn is fuzzy but not loose', () => {
    expect(mentionedIn('give pantoprazol forty', 'Pantoprazole')).toBe(true);
    expect(mentionedIn('give pain killer', 'Pan')).toBe(false);
  });
});

describe('draftHash', () => {
  const base = {
    items: [{ id: 'a', medicineGeneric: 'Pantoprazole', medicineBrand: 'Pan', strength: '40 mg', form: 'tablet', dose: '1 tablet', frequency: '1-0-0', timing: 'BEFORE_FOOD', durationDays: 14, instructionsEn: null, allowedAlternatives: ['Pantocid'] }],
    adviceEn: 'Avoid oily food', dangerSigns: ['Chest pain'], followUpDays: 14, language: 'te-IN',
  };
  it('changes when the dose, advice or language changes', () => {
    const h = draftHash(base);
    expect(draftHash({ ...base })).toBe(h);
    expect(draftHash({ ...base, adviceEn: 'Avoid spicy food' })).not.toBe(h);
    expect(draftHash({ ...base, language: 'hi-IN' })).not.toBe(h);
    expect(draftHash({ ...base, items: [{ ...base.items[0]!, durationDays: 7 }] })).not.toBe(h);
  });
});
