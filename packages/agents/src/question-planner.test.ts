import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MOCK_FIXTURES } from '@nuskha/providers';
import type { HistoryLite } from '@nuskha/clinical';
import { planNextQuestion } from './question-planner';

const NOW = new Date('2026-11-29T00:00:00Z');
const monthsAgo = (m: number): Date =>
  new Date(NOW.getTime() - m * 30.5 * 24 * 60 * 60 * 1000);

const ENV_KEYS = ['LLM_PROVIDER', 'OPENAI_API_KEY'];
let saved: Record<string, string | undefined>;
let savedFixture: unknown;

beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  savedFixture = MOCK_FIXTURES['question-planner'];
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  MOCK_FIXTURES['question-planner'] = savedFixture;
});

describe('planNextQuestion', () => {
  it('without any key falls back to the deterministic planner', async () => {
    // LLM_PROVIDER unset + OPENAI_API_KEY unset → mode auto resolves to key-not-set stub → KeyNotSetError → fallback
    const q = await planNextQuestion({
      symptomsEn: 'I have chest burning',
      categories: ['ACID_REFLUX'],
      asked: [],
      history: [],
      maxQuestions: 10,
      historySkipMonths: 12,
      now: NOW,
    });
    expect(q?.id).toBe('acidity_history');
    expect(q?.source).toBe('bank');
  });

  it('in mock LLM mode picks the fixture bank id when the picker is valid', async () => {
    process.env.LLM_PROVIDER = 'mock';
    const q = await planNextQuestion({
      symptomsEn: 'I have chest burning',
      categories: ['ACID_REFLUX'],
      asked: [],
      history: [],
      maxQuestions: 10,
      historySkipMonths: 12,
      now: NOW,
    });
    expect(q?.id).toBe('acidity_history');
    expect(q?.source).toBe('bank');
    expect(q?.category).toBe('ACID_REFLUX');
  });

  it('applies the confirmOnly rewrite when the picked bank id has an old-history match', async () => {
    process.env.LLM_PROVIDER = 'mock';
    MOCK_FIXTURES['question-planner'] = {
      source: 'bank',
      id: 'antacid_use',
      textEn: 'Do you take antacids regularly (like Gelusil or Pan-D)?',
      answerType: 'YES_NO',
      choices: null,
      category: 'ACID_REFLUX',
      rationale: 'confirm an old history entry',
    };
    const history: HistoryLite[] = [
      { key: 'MEDICATION:antacid', recordedAt: monthsAgo(24), status: 'ACTIVE' },
    ];
    const q = await planNextQuestion({
      symptomsEn: 'chest burning again',
      categories: ['ACID_REFLUX'],
      asked: [],
      history,
      maxQuestions: 10,
      historySkipMonths: 12,
      now: NOW,
    });
    expect(q?.id).toBe('antacid_use');
    expect(q?.confirmOnly).toBe(true);
    expect(q?.textEn).toMatch(/Earlier you said antacid/i);
  });

  it('returns a generated question when the LLM chooses source=generated', async () => {
    process.env.LLM_PROVIDER = 'mock';
    MOCK_FIXTURES['question-planner'] = {
      source: 'generated',
      id: 'gen_milk_trigger',
      textEn: 'Does drinking cold milk make the burning worse?',
      answerType: 'YES_NO',
      choices: null,
      category: 'ACID_REFLUX',
      rationale: 'patient mentioned milk',
    };
    const q = await planNextQuestion({
      symptomsEn: 'burning gets worse after milk',
      categories: ['ACID_REFLUX'],
      asked: [],
      history: [],
      maxQuestions: 10,
      historySkipMonths: 12,
      now: NOW,
    });
    expect(q?.source).toBe('generated');
    expect(q?.id).toBe('gen_milk_trigger');
    expect(q?.textEn).toMatch(/milk/i);
  });

  it('prefixes a generated id with gen_ when the LLM forgets', async () => {
    process.env.LLM_PROVIDER = 'mock';
    MOCK_FIXTURES['question-planner'] = {
      source: 'generated',
      id: 'milk-trigger',
      textEn: 'Does drinking cold milk make the burning worse?',
      answerType: 'YES_NO',
      choices: null,
      category: 'ACID_REFLUX',
      rationale: '',
    };
    const q = await planNextQuestion({
      symptomsEn: 'burning after milk',
      categories: ['ACID_REFLUX'],
      asked: [],
      history: [],
      maxQuestions: 10,
      historySkipMonths: 12,
      now: NOW,
    });
    expect(q?.id).toBe('gen_milk-trigger');
  });

  it('falls back to deterministic when the LLM picks an unknown bank id', async () => {
    process.env.LLM_PROVIDER = 'mock';
    MOCK_FIXTURES['question-planner'] = {
      source: 'bank',
      id: 'this_id_does_not_exist',
      textEn: 'placeholder',
      answerType: 'YES_NO',
      choices: null,
      category: 'ACID_REFLUX',
      rationale: '',
    };
    const q = await planNextQuestion({
      symptomsEn: 'chest burning',
      categories: ['ACID_REFLUX'],
      asked: [],
      history: [],
      maxQuestions: 10,
      historySkipMonths: 12,
      now: NOW,
    });
    // deterministic planner's first choice for ACID_REFLUX
    expect(q?.id).toBe('acidity_history');
    expect(q?.source).toBe('bank');
  });

  it('falls back when the LLM picks an already-asked id', async () => {
    process.env.LLM_PROVIDER = 'mock';
    MOCK_FIXTURES['question-planner'] = {
      source: 'bank',
      id: 'acidity_history',
      textEn: 'Do you often get acidity or heartburn?',
      answerType: 'YES_NO',
      choices: null,
      category: 'ACID_REFLUX',
      rationale: '',
    };
    const q = await planNextQuestion({
      symptomsEn: 'chest burning',
      categories: ['ACID_REFLUX'],
      asked: ['acidity_history'],
      history: [],
      maxQuestions: 10,
      historySkipMonths: 12,
      now: NOW,
    });
    expect(q?.id).not.toBe('acidity_history');
    expect(q?.source).toBe('bank');
  });

  it('returns null when the LLM says there is nothing to ask', async () => {
    process.env.LLM_PROVIDER = 'mock';
    MOCK_FIXTURES['question-planner'] = {
      source: 'bank',
      id: '__none__',
      textEn: '',
      answerType: 'YES_NO',
      choices: null,
      category: 'GENERAL',
      rationale: 'nothing left to ask',
    };
    const q = await planNextQuestion({
      symptomsEn: 'x',
      categories: ['ACID_REFLUX'],
      asked: [],
      history: [],
      maxQuestions: 10,
      historySkipMonths: 12,
      now: NOW,
    });
    expect(q).toBeNull();
  });

  it('honours maxQuestions without calling the LLM', async () => {
    process.env.LLM_PROVIDER = 'mock';
    const q = await planNextQuestion({
      symptomsEn: 'x',
      categories: ['ACID_REFLUX'],
      asked: ['a', 'b', 'c'],
      history: [],
      maxQuestions: 3,
      historySkipMonths: 12,
      now: NOW,
    });
    expect(q).toBeNull();
  });
});
