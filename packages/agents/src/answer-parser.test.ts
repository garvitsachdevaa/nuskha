import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseAnswer } from './answer-parser';

const ENV = ['LLM_PROVIDER', 'OPENAI_API_KEY'];
let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
  for (const k of ENV) delete process.env[k];
  process.env.LLM_PROVIDER = 'mock';
});
afterEach(() => {
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe('parseAnswer deterministic pre-pass', () => {
  it('recognises English yes/no', async () => {
    expect(await parseAnswer({ question: 'q', answerType: 'YES_NO', answerText: 'yes' })).toEqual({ kind: 'YES' });
    expect(await parseAnswer({ question: 'q', answerType: 'YES_NO', answerText: 'no' })).toEqual({ kind: 'NO' });
  });

  it('recognises Hindi/Telugu yes/no that leaked through translation', async () => {
    expect(await parseAnswer({ question: 'q', answerType: 'YES_NO', answerText: 'haan' })).toEqual({ kind: 'YES' });
    expect(await parseAnswer({ question: 'q', answerType: 'YES_NO', answerText: 'avunu' })).toEqual({ kind: 'YES' });
    expect(await parseAnswer({ question: 'q', answerType: 'YES_NO', answerText: 'nahi' })).toEqual({ kind: 'NO' });
  });

  it('extracts a NUMBER answer', async () => {
    const r = await parseAnswer({ question: 'how many days?', answerType: 'NUMBER', answerText: 'about 3 days' });
    expect(r.kind).toBe('NUMBER');
    expect(r.value).toBe(3);
  });

  it('matches a CHOICE answer substring', async () => {
    const r = await parseAnswer({
      question: 'which joint?',
      answerType: 'CHOICE',
      choices: ['knee', 'back', 'shoulder'],
      answerText: 'my left knee hurts',
    });
    expect(r.kind).toBe('CHOICE');
    expect(r.value).toBe('knee');
  });

  it('empty input is UNCLEAR', async () => {
    expect(await parseAnswer({ question: 'q', answerType: 'YES_NO', answerText: '  ' })).toEqual({
      kind: 'UNCLEAR',
    });
  });
});
