import { describe, expect, it } from 'vitest';
import { isApplicable, nextQuestion, type HistoryLite } from './questions';

describe('audience filter', () => {
  const base = { categories: ['GENERAL'], history: [], maxQuestions: 50, historySkipMonths: 12 };
  const askAll = (patient?: { sex?: 'MALE' | 'FEMALE' | 'OTHER'; age?: number }) => {
    const asked: string[] = [];
    for (let i = 0; i < 50; i++) {
      const q = nextQuestion({ ...base, asked, ...(patient ? { patient } : {}) });
      if (!q) break;
      asked.push(q.id);
    }
    return asked;
  };
  it('never asks a man about pregnancy', () => {
    expect(askAll({ sex: 'MALE', age: 45 })).not.toContain('pregnant_check');
  });
  it('never asks a 70-year-old woman about pregnancy', () => {
    expect(askAll({ sex: 'FEMALE', age: 70 })).not.toContain('pregnant_check');
  });
  it('asks a 28-year-old woman', () => {
    expect(askAll({ sex: 'FEMALE', age: 28 })).toContain('pregnant_check');
  });
  it('allows unknown age and sex, and does not exclude OTHER from female-only questions', () => {
    const q = { id: 'x', textEn: 'x', answerType: 'YES_NO' as const, priority: 1, requiresSex: 'FEMALE' as const, ageMin: 12, ageMax: 55 };
    expect(isApplicable(q, {})).toBe(true);
    expect(isApplicable(q, { sex: 'OTHER', age: 30 })).toBe(true);
    expect(isApplicable(q, { sex: 'MALE', age: 30 })).toBe(false);
  });
});

const NOW = new Date('2026-11-29T00:00:00Z');
const monthsAgo = (m: number): Date => new Date(NOW.getTime() - m * 30.5 * 24 * 60 * 60 * 1000);

describe('nextQuestion', () => {
  it('returns a priority-1 ACID_REFLUX question first for an acid-reflux case', () => {
    const q = nextQuestion({
      categories: ['ACID_REFLUX'],
      asked: [],
      history: [],
      maxQuestions: 10,
      historySkipMonths: 12,
      now: NOW,
    });
    expect(q?.id).toBe('acidity_history');
    expect(q?.confirmOnly).toBeUndefined();
  });

  it('skips antacid_use entirely when the patient reported it 2 months ago', () => {
    const history: HistoryLite[] = [
      { key: 'MEDICATION:antacid', recordedAt: monthsAgo(2), status: 'ACTIVE' },
    ];
    for (let i = 0; i < 20; i++) {
      const q = nextQuestion({
        categories: ['ACID_REFLUX'],
        asked: Array.from({ length: i }, (_, j) => `__dummy_${j}`),
        history,
        maxQuestions: 100,
        historySkipMonths: 12,
        now: NOW,
      });
      expect(q?.id).not.toBe('antacid_use');
      if (q === null) break;
    }
  });

  it('returns a confirmOnly question when the history item is older than historySkipMonths', () => {
    const history: HistoryLite[] = [
      { key: 'MEDICATION:antacid', recordedAt: monthsAgo(24), status: 'ACTIVE' },
    ];
    // Iterate until antacid_use shows up — assert its shape when it does.
    const asked: string[] = [];
    let seen: ReturnType<typeof nextQuestion> = null;
    for (let i = 0; i < 100; i++) {
      const q = nextQuestion({
        categories: ['ACID_REFLUX'],
        asked,
        history,
        maxQuestions: 100,
        historySkipMonths: 12,
        now: NOW,
      });
      if (!q) break;
      if (q.id === 'antacid_use') {
        seen = q;
        break;
      }
      asked.push(q.id);
    }
    expect(seen?.id).toBe('antacid_use');
    expect(seen?.confirmOnly).toBe(true);
    expect(seen?.textEn).toMatch(/Earlier you said antacid/i);
    expect(seen?.answerType).toBe('YES_NO');
  });

  it('respects maxQuestions (returns null once limit reached)', () => {
    const q = nextQuestion({
      categories: ['CARDIAC'],
      asked: ['q1', 'q2', 'q3'],
      history: [],
      maxQuestions: 3,
      historySkipMonths: 12,
      now: NOW,
    });
    expect(q).toBeNull();
  });

  it('always includes GENERAL even if caller did not pass it', () => {
    // Walk through until GENERAL questions appear.
    const asked: string[] = [];
    let saw = false;
    for (let i = 0; i < 25; i++) {
      const q = nextQuestion({
        categories: ['CARDIAC'],
        asked,
        history: [],
        maxQuestions: 25,
        historySkipMonths: 12,
        now: NOW,
      });
      if (!q) break;
      if (q.id === 'drug_allergy_specific' || q.id.startsWith('current_')) saw = true;
      asked.push(q.id);
    }
    expect(saw).toBe(true);
  });

  it('interleaves categories: first two questions come from different categories', () => {
    const asked: string[] = [];
    const first = nextQuestion({
      categories: ['CARDIAC', 'ACID_REFLUX'],
      asked,
      history: [],
      maxQuestions: 10,
      historySkipMonths: 12,
      now: NOW,
    });
    expect(first).not.toBeNull();
    asked.push(first!.id);
    const second = nextQuestion({
      categories: ['CARDIAC', 'ACID_REFLUX'],
      asked,
      history: [],
      maxQuestions: 10,
      historySkipMonths: 12,
      now: NOW,
    });
    // first is from CARDIAC (priority 1 cardiac_history), second from ACID_REFLUX (acidity_history)
    expect(first?.id).toBe('cardiac_history');
    expect(second?.id).toBe('acidity_history');
  });

  it('returns null when asked list already contains every available question', () => {
    const asked = [
      // CARDIAC
      'cardiac_history', 'pain_on_exertion', 'bp_history', 'diabetes_history',
      'pain_rest_relief', 'pain_duration_min', 'palpitations', 'ankle_swelling',
      'tobacco', 'cholesterol_history', 'family_heart', 'sleep_breathless',
      // GENERAL (auto-appended) — pregnant_check filtered by MALE patient below
      'drug_allergy_specific', 'drug_allergy_which',
      'current_bp_meds', 'current_diabetes_meds', 'current_other_meds',
      'alcohol_use',
      'symptom_duration_days', 'appetite_change', 'sleep_change',
    ];
    const q = nextQuestion({
      categories: ['CARDIAC'],
      asked,
      history: [],
      patient: { sex: 'MALE', age: 40 },
      maxQuestions: 100,
      historySkipMonths: 12,
      now: NOW,
    });
    expect(q).toBeNull();
  });
});
