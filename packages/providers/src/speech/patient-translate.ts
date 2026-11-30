// Translating what the patient sees or hears. With an OpenAI key (and translation on auto), this uses
// the LLM translator with the patient's context: it keeps meaning ("No vomiting" is a fact, not an
// order), the respectful form, and verbs that match the patient's gender — things a plain machine
// translator gets wrong on short fragments. Otherwise, or if the LLM fails, the configured translator
// (Sarvam, …) is used. A translator chosen explicitly in TRANSLATE_PROVIDER is always respected.
import type { LangCode } from '@nuskha/contracts';
import { providers } from '../factory';
import { isKeySet } from '../keys';
import { llmTranslate } from './llm-translate';
import type { TranslateContext } from './types';

function useLlm(): boolean {
  const t = (process.env.TRANSLATE_PROVIDER || 'auto').trim();
  const l = (process.env.LLM_PROVIDER || 'auto').trim();
  return t === 'auto' && (l === 'auto' || l === 'openai') && isKeySet('OPENAI_API_KEY');
}

export async function translateForPatient(
  text: string,
  opts: { to: LangCode; from?: LangCode; context: TranslateContext },
): Promise<string> {
  const from = opts.from ?? 'en-IN';
  if (opts.to === from || !text.trim()) return text;
  if (useLlm()) {
    try {
      return await llmTranslate.translate(text, { from, to: opts.to, context: opts.context });
    } catch (e) {
      console.warn('[translate] patient-aware translation failed, using the standard translator:', e instanceof Error ? e.message.slice(0, 160) : e);
    }
  }
  return providers.translate().translate(text, { from, to: opts.to, context: opts.context });
}

/** Several lines (e.g. the patient's points) in one go, so each line keeps the others as context. */
export async function translateLinesForPatient(
  lines: string[],
  opts: { to: LangCode; from?: LangCode; context: TranslateContext },
): Promise<string[]> {
  const from = opts.from ?? 'en-IN';
  if (opts.to === from || lines.length === 0) return lines;
  if (useLlm() && lines.length > 1) {
    try {
      const out = (await llmTranslate.translate(lines.join('\n'), { from, to: opts.to, context: opts.context }))
        .split('\n').map((l) => l.trim()).filter(Boolean);
      if (out.length === lines.length) return out;
    } catch (e) {
      console.warn('[translate] patient-aware translation failed, translating line by line:', e instanceof Error ? e.message.slice(0, 160) : e);
    }
  }
  return Promise.all(lines.map((l) => translateForPatient(l, { ...opts, from })));
}
