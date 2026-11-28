import { z } from 'zod';
import type { Translator } from './types';
import { providers } from '../factory'; // used at call time only, so the import cycle is safe

const TranslateOut = z.object({ text: z.string() });

/** Translation via the LLM (registered as translate provider "llm"). */
export const llmTranslate: Translator = {
  async translate(text, { from, to }) {
    if (from === to) return text;
    const out = await providers.llm().json({
      tier: 'fast',
      system: [
        '#agent:translate',
        `Translate the user's text from ${from} to ${to}.`,
        'Keep medicine names in English. Keep numbers and durations exact. Do not add or remove information.',
        'Output JSON: { "text": string }',
      ].join('\n'),
      user: text,
      schema: TranslateOut,
    });
    return out.text;
  },
};
