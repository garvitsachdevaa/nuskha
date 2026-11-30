// Structured intake: one-go story → record + read-back + only the follow-ups that matter.
import { beforeAll, describe, expect, it } from 'vitest';
import { categoriesMentionedIn } from '@nuskha/clinical';
import {
  cleanPoints,
  runStructuredIntake,
  safeAcknowledgement,
  sanitiseFollowUps,
  STRUCTURED_INTAKE_OPENING_EN,
} from './structured-intake';

beforeAll(() => {
  process.env.LLM_PROVIDER = 'mock';
});

describe('structured intake', () => {
  it('extracts the record, a read-back and a capped list of follow-ups (mock)', async () => {
    const r = await runStructuredIntake({ narrativeEn: 'I have chest burning for three days', maxFollowUps: 3 });
    expect(r.source).toBe('agent');
    expect(r.symptomJson.symptoms[0]?.name).toBe('chest burning');
    expect(r.points).toEqual(['Chest burning for 3 days', 'Worse after food']);
    expect(r.followUps.length).toBeGreaterThan(0);
    expect(r.followUps.length).toBeLessThanOrEqual(3);
  });

  it('asks nothing on the final pass (maxFollowUps 0)', async () => {
    const r = await runStructuredIntake({ narrativeEn: 'I have chest burning for three days', maxFollowUps: 0 });
    expect(r.followUps).toEqual([]);
  });

  it('drops unknown bank ids, repeats, wrong-sex questions and anything over the budget', () => {
    const out = sanitiseFollowUps(
      [
        { source: 'bank', id: 'not_a_real_id', textEn: 'x?', answerType: 'YES_NO', reason: '' },
        { source: 'bank', id: 'worse_after_food', textEn: 'ignored', answerType: 'YES_NO', reason: '' },
        { source: 'generated', id: 'spread', textEn: 'Does it spread to your arm?', answerType: 'YES_NO', reason: '' },
        { source: 'generated', id: 'spread2', textEn: 'Does it spread to your arm?', answerType: 'YES_NO', reason: '' },
        { source: 'generated', id: 'choice', textEn: 'Which side?', answerType: 'CHOICE', choices: ['left'], reason: '' },
        { source: 'generated', id: 'extra', textEn: 'One more?', answerType: 'TEXT', reason: '' },
      ],
      { max: 2, asked: [] },
    );
    expect(out.map((q) => q.id)).toEqual(['worse_after_food', 'gen_spread']);
    // Bank picks keep the reviewed wording, not the LLM's.
    expect(out[0]!.textEn).toBe('Does the burning get worse after meals?');
  });

  it('never repeats an already-asked question', () => {
    const out = sanitiseFollowUps(
      [{ source: 'generated', id: 'gen_spread', textEn: 'Does it spread?', answerType: 'YES_NO', reason: '' }],
      { max: 3, asked: ['gen_spread'] },
    );
    expect(out).toEqual([]);
  });

  it('cleans the points: trims, drops full stops, empties and duplicates, caps at 10', () => {
    expect(cleanPoints(['  No fever. ', '', 'no fever', 'Takes Pan 40'])).toEqual(['No fever', 'Takes Pan 40']);
    expect(cleanPoints(Array.from({ length: 15 }, (_, i) => `Point ${i}`))).toHaveLength(10);
  });

  it('without an LLM, still gives one point per sentence the patient said', async () => {
    process.env.LLM_PROVIDER = 'none-such';
    try {
      const r = await runStructuredIntake({ narrativeEn: 'Chest burning for three days. No fever', maxFollowUps: 0 });
      expect(r.source).toBe('fallback');
      expect(r.points).toEqual(['Chest burning for three days', 'No fever']);
    } finally {
      process.env.LLM_PROVIDER = 'mock';
    }
  });

  it('finds symptom categories in a free-text story', () => {
    expect(categoriesMentionedIn('I have chest burning and a cough since Monday')).toEqual(
      expect.arrayContaining(['ACID_REFLUX', 'CARDIAC', 'RESPIRATORY']),
    );
    expect(categoriesMentionedIn('nothing relevant here')).toEqual([]);
  });

  it('the opening question asks for the whole story in one go', () => {
    for (const w of ['since when', 'better or worse', 'medicines', 'allergies']) {
      expect(STRUCTURED_INTAKE_OPENING_EN).toContain(w);
    }
  });

  it('keeps a warm, plain acknowledgement of the story', () => {
    const ack = 'Thank you for telling me. Burning in your chest for three days, that must be uncomfortable.';
    expect(safeAcknowledgement(`  ${ack}  `)).toBe(ack);
  });

  it('drops an acknowledgement that reassures, guesses a cause, advises or asks (R1)', () => {
    for (const bad of [
      "Thank you. Don't worry, it is nothing serious.",
      'Thank you. You are fine.',
      'This sounds like acidity.',
      'It might be an infection.',
      'You should take rest and drink water.',
      'Thank you for telling me. Since when is it there?',
      'x'.repeat(301),
      '   ',
    ]) {
      expect(safeAcknowledgement(bad)).toBe('');
    }
  });
});
