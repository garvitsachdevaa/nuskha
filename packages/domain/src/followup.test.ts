import { describe, expect, it } from 'vitest';
import {
  atIst,
  buildCheckinSteps,
  buildReminderSteps,
  checkinDaysFor,
  dangerSigns,
  FOLLOWUP_PHRASES,
  inQuietHours,
  istDayStart,
  planReminders,
} from './followup';
import { nextStepId, walk, type Step } from './calls';

const speak = async () => '';
const ist = (iso: string) => new Date(`${iso}+05:30`);

describe('IST time helpers', () => {
  it('works in IST regardless of server timezone', () => {
    const start = istDayStart(ist('2026-11-29T00:30:00'));
    expect(start.toISOString()).toBe('2026-11-28T18:30:00.000Z');
    expect(atIst(start, '08:00', 1).toISOString()).toBe('2026-11-30T02:30:00.000Z');
  });
  it('quiet hours wrap midnight (21:30–07:00)', () => {
    expect(inQuietHours(ist('2026-11-29T22:00:00'), '21:30', '07:00')).toBe(true);
    expect(inQuietHours(ist('2026-11-29T06:59:00'), '21:30', '07:00')).toBe(true);
    expect(inQuietHours(ist('2026-11-29T08:00:00'), '21:30', '07:00')).toBe(false);
    expect(inQuietHours(ist('2026-11-29T20:00:00'), '21:30', '07:00')).toBe(false);
  });
});

describe('planReminders', () => {
  const items = [
    { generic: 'Pantoprazole', frequency: '1-0-0', durationDays: 14, timing: 'BEFORE_FOOD' },
    { generic: 'Paracetamol', frequency: '1-0-1', durationDays: 3, timing: 'AFTER_FOOD' },
  ];
  it('one reminder per slot listing all medicines due then, only future slots, until the longest course ends', () => {
    const r = planReminders(items, ist('2026-11-29T12:00:00')); // signed at noon: today's 08:00 is past
    expect(r[0]).toEqual({ dueAt: ist('2026-11-29T20:00:00'), medicineName: 'Paracetamol' });
    expect(r[1]).toEqual({ dueAt: ist('2026-11-30T08:00:00'), medicineName: 'Pantoprazole, Paracetamol' });
    // Paracetamol runs days 0–2 (3 days), Pantoprazole days 0–13.
    expect(r.filter((x) => x.medicineName.includes('Paracetamol'))).toHaveLength(5); // d0 N, d1 M+N, d2 M+N
    expect(r.at(-1)).toEqual({ dueAt: ist('2026-12-12T08:00:00'), medicineName: 'Pantoprazole' });
    expect(r.every((x) => x.dueAt > ist('2026-11-29T12:00:00'))).toBe(true);
  });
  it('check-in days are 3, 7 and the follow-up day', () => {
    expect(checkinDaysFor(14)).toEqual([3, 7, 14]);
    expect(checkinDaysFor(7)).toEqual([3, 7]);
    expect(checkinDaysFor(null)).toEqual([3, 7]);
  });
});

describe('danger screen (R7)', () => {
  it('catches danger words in English and Indian languages, respecting simple negation', () => {
    expect(dangerSigns(['I have chest pain since morning'])).toContain('chest pain');
    expect(dangerSigns(['సాయంత్రం నుండి ఊపిరి ఆడటం లేదు'])).toContain('ఊపిరి');
    expect(dangerSigns(['मुझे सांस लेने में तकलीफ है'])).toContain('सांस');
    expect(dangerSigns(['no chest pain, feeling better'])).toEqual([]);
    expect(dangerSigns(['much better now'])).toEqual([]);
  });
});

function path(steps: Step[], answers: string[]): string[] {
  const out: string[] = [];
  let turn = walk(steps, 0);
  out.push(...turn.stepIds);
  for (const a of answers) {
    if (!turn.gatherStep) break;
    turn = walk(steps, steps.findIndex((s) => s.id === nextStepId(turn.gatherStep!, a as never)));
    out.push(...turn.stepIds);
  }
  return out;
}

describe('check-in script (R7, conservative)', () => {
  const input = { language: 'hi-IN', patientFirstName: 'Shubham', doctorName: 'Dr. S. Mehta', boothName: 'AAM Kothapalli', missedDoses: true };
  it('starts with the disclosure (R14) and mentions missed doses when flagged', async () => {
    const steps = await buildCheckinSteps(input, speak);
    expect(steps[0]!.id).toBe('disclose');
    expect(steps[0]!.say.map((s) => s.textEn)).toEqual(expect.arrayContaining([expect.stringMatching(/automated assistant/), expect.stringMatching(/doses were missed/)]));
  });
  it('BETTER → complete medicines; SAME and WORSE → revisit + offer to book; DANGER → 108 + doctor alert', async () => {
    const steps = await buildCheckinSteps(input, speak);
    expect(path(steps, ['BETTER']).at(-1)).toBe('better');
    expect(path(steps, ['SAME', 'YES']).slice(-2)).toEqual(['revisit', 'booked']);
    expect(path(steps, ['WORSE', 'NO']).slice(-2)).toEqual(['revisit', 'revisit_soon']);
    expect(path(steps, ['DANGER']).at(-1)).toBe('danger');
    expect(steps.find((s) => s.id === 'danger')).toMatchObject({ effect: 'DANGER_ALERT', end: true });
    expect(steps.find((s) => s.id === 'booked')!.effect).toBe('BOOK_APPOINTMENT');
  });
  it('unclear twice → human callback', async () => {
    const steps = await buildCheckinSteps(input, speak);
    expect(path(steps, ['UNCLEAR', 'UNCLEAR']).at(-1)).toBe('callback_flag');
    expect(steps.find((s) => s.id === 'callback_flag')!.effect).toBe('HUMAN_CALLBACK');
  });
  it('no phrase ever says there is no need to visit, in any language', () => {
    for (const p of Object.values(FOLLOWUP_PHRASES)) {
      const all = [p.better, p.revisit, p.revisitSoon, p.danger, p.callback, p.booked('X')].join(' ').toLowerCase();
      expect(all).not.toMatch(/no need|not need|ज़रूरत नहीं|అవసరం లేదు|தேவையில்லை/);
    }
    expect(FOLLOWUP_PHRASES['en-IN']!.danger).toMatch(/108/);
  });
});

describe('reminder script', () => {
  it('groups the slot medicines with purposes and a shared food timing', async () => {
    const steps = await buildReminderSteps(
      { language: 'en-IN', patientFirstName: 'Shubham', medicines: [{ generic: 'Pantoprazole', purpose: 'acidity', timing: 'BEFORE_FOOD' }, { generic: 'Domperidone', purpose: null, timing: 'BEFORE_FOOD' }] },
      speak,
    );
    expect(steps[0]!.say[0]!.text).toMatch(/automated assistant/);
    expect(steps.find((s) => s.id === 'remind')!.say[0]!.text).toBe("Shubham ji, it's time for your medicines: Pantoprazole (acidity), Domperidone. Take them before food.");
    expect(path(steps, ['YES']).at(-1)).toBe('taken');
    expect(path(steps, ['NO']).at(-1)).toBe('not_taken');
    expect(steps.find((s) => s.id === 'taken')!.effect).toBe('REMINDER_TAKEN');
  });
  it('mixed food timings are said per medicine', async () => {
    const steps = await buildReminderSteps(
      { language: 'en-IN', patientFirstName: 'S', medicines: [{ generic: 'A', purpose: null, timing: 'BEFORE_FOOD' }, { generic: 'B', purpose: 'pain', timing: 'AFTER_FOOD' }] },
      speak,
    );
    expect(steps.find((s) => s.id === 'remind')!.say[0]!.text).toBe("S ji, it's time for your medicines: A (before food), B (pain, after food).");
  });
});
