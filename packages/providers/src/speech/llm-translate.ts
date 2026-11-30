import { z } from 'zod';
import type { TranslateContext, Translator } from './types';
import { providers } from '../factory'; // used at call time only, so the import cycle is safe

const TranslateOut = z.object({ text: z.string() });

/** Rules for text said to a patient: meaning, respect and the patient's gender. */
export function patientRules(ctx: TranslateContext): string[] {
  const a = ctx.addressee;
  const child = a?.age !== undefined && a.age < 15;
  const who = a?.sex === 'MALE' ? (child ? 'a boy' : 'a man') : a?.sex === 'FEMALE' ? (child ? 'a girl' : 'a woman') : null;
  const rules = [
    'The text is said to a patient at a village health centre, by a health assistant or their doctor.',
    'Use the respectful form of address (Hindi/Urdu "आप"/"آپ", Telugu "మీరు", Tamil "நீங்கள்", Bengali "আপনি", Marathi "तुम्ही") and simple everyday words a villager uses.',
    who
      ? `GENDER: the patient is ${who}. Every verb, adjective and participle that refers to the patient must agree with that gender (Hindi: "आप कैसा महसूस कर रहे हैं" for a man, "आप कैसा महसूस कर रही हैं" for a woman).`
      : 'GENDER: the patient\'s gender is not known: choose sentence forms that avoid gendered verbs for the patient.',
    'The assistant has no gender: never use a gendered first-person verb for the assistant (Hindi: "मुझे समझ आया", not "मैं समझा"/"मैं समझी").',
  ];
  if (ctx.kind === 'points') {
    rules.push(
      'Each line is a FACT the patient told us about their own health. Translate it as a short statement of fact, never as a command or advice.',
      'Examples (Hindi): "No vomiting" → "उल्टी नहीं हो रही है" (never "उल्टी मत करो"); "Fever for 3 days" → "3 दिन से बुखार है"; "Worse after food" → "खाने के बाद ज़्यादा होता है".',
    );
  } else if (ctx.kind === 'instructions') {
    rules.push('Doctor\'s instructions stay polite instructions in the respectful form (Hindi: "तीखा खाना न खाएँ", "खाने के बाद लें"); facts stay facts.');
  } else {
    rules.push(
      'Questions stay questions. Any of the patient\'s own points read back inside the text are facts they said, not commands ("No vomiting" → Hindi "उल्टी नहीं हो रही है", never "उल्टी मत करो").',
    );
  }
  return rules;
}

/** Translation via the LLM (registered as translate provider "llm"). */
export const llmTranslate: Translator = {
  async translate(text, { from, to, context }) {
    if (from === to) return text;
    const out = await providers.llm().json({
      // The full model with minimal reasoning: correct in Indian languages (the small model mixes scripts
      // in Telugu) and still fast (~2–3 s).
      tier: 'smart',
      effort: 'minimal',
      system: [
        '#agent:translate',
        `Translate the user's text from ${from} to ${to}.`,
        `Write the whole translation in the normal script of ${to} (Devanagari for hi-IN, Telugu script for te-IN, …).`,
        'Translate every word: leave nothing in English except medicine names (keep those in English letters).',
        'Write numbers as digits and keep durations and units (°F, mg, ml) exactly.',
        'Do not add, drop or reverse information: a "no"/"not" stays a "no"/"not".',
        'If the text has several lines, return exactly the same number of lines, in the same order.',
        'Keep tokens like [[1]] exactly as they are.',
        ...(context ? patientRules(context) : []),
        'Output JSON: { "text": string }',
      ].join('\n'),
      user: text,
      schema: TranslateOut,
    });
    return out.text;
  },
};
