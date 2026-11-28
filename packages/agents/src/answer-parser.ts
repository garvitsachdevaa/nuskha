import { z } from 'zod';
import { providers } from '@nuskha/providers';

const SYSTEM = [
  '#agent:answer-parser',
  "You convert a patient's spoken answer into { kind, value? } for a specific question.",
  '',
  'kind is YES | NO | NUMBER | CHOICE | TEXT | UNCLEAR.',
  '- For NUMBER, value is a number.',
  '- For CHOICE, value is one of the provided choices.',
  '- For TEXT, value is the patient\'s answer trimmed to one short line.',
  '- For UNCLEAR, omit value.',
  '',
  'Accept Hindi/Telugu yes-no that may have leaked through translation:',
  '  "haan" / "haanji" / "avunu" / "ha" => YES',
  '  "nahi" / "nahin" / "kaadu" / "no" => NO',
].join('\n');

export const AnswerOut = z.object({
  kind: z.enum(['YES', 'NO', 'NUMBER', 'CHOICE', 'TEXT', 'UNCLEAR']),
  value: z.union([z.string(), z.number()]).optional(),
});
export type AnswerOut = z.infer<typeof AnswerOut>;

export type AnswerParseInput = {
  question: string;
  answerType: 'YES_NO' | 'NUMBER' | 'CHOICE' | 'TEXT';
  choices?: string[];
  answerText: string;
};

/** Cheap deterministic pre-pass: catches the most common yes/no words before the LLM. */
const YES_RE = /\b(yes|yeah|yup|haan|ha|haanji|ji|avunu|correct|right|sahi)\b/i;
const NO_RE = /\b(no|nope|nahi|nahin|kaadu|wrong|incorrect|galat)\b/i;

export async function parseAnswer(input: AnswerParseInput): Promise<AnswerOut> {
  const text = input.answerText.trim();
  if (!text) return { kind: 'UNCLEAR' };

  if (input.answerType === 'YES_NO') {
    if (YES_RE.test(text) && !NO_RE.test(text)) return { kind: 'YES' };
    if (NO_RE.test(text) && !YES_RE.test(text)) return { kind: 'NO' };
  }
  if (input.answerType === 'NUMBER') {
    const m = text.match(/-?\d+(?:\.\d+)?/);
    if (m) return { kind: 'NUMBER', value: Number(m[0]) };
  }
  if (input.answerType === 'CHOICE' && input.choices?.length) {
    const lower = text.toLowerCase();
    const hit = input.choices.find((c) => lower.includes(c.toLowerCase()));
    if (hit) return { kind: 'CHOICE', value: hit };
  }

  // Fall back to the LLM for anything the pre-pass can't decide.
  return providers.llm().json({
    tier: 'fast',
    system: SYSTEM,
    user: JSON.stringify({
      question: input.question,
      answerType: input.answerType,
      ...(input.choices ? { choices: input.choices } : {}),
      answerText: text,
    }),
    schema: AnswerOut,
  });
}
