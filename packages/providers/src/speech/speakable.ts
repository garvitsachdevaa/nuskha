// Text that a voice will read aloud. Patient-language text keeps medicine names and units in English
// letters ("Pantoprazole 40 mg"), which is right on paper but a Hindi/Telugu voice reads such words
// badly, and "mg" letter by letter. Before speaking, those words are written in the patient's script
// the way they are said ("पैंटोप्राज़ोल 40 मिलीग्राम"). Only the spoken copy changes; printed text and
// the R1/R5 medicine checks keep the English names.
import { z } from 'zod';
import { providers } from '../factory';
import { isKeySet } from '../keys';

const UNITS_EN: [RegExp, string][] = [
  [/(\d)\s*mg\b/gi, '$1 milligrams'],
  [/(\d)\s*mcg\b/gi, '$1 micrograms'],
  [/(\d)\s*ml\b/gi, '$1 millilitres'],
  [/(\d)\s*g\b/gi, '$1 grams'],
];

/** English: just say the units in full. */
function speakableEnglish(text: string): string {
  return UNITS_EN.reduce((t, [re, to]) => t.replace(re, to), text);
}

const SPEAKABLE = `#agent:speakable
The text will be read aloud by a text-to-speech voice in the language named below.
Rewrite ONLY the words written in English (Latin) letters — medicine and brand names, units such as mg/ml,
abbreviations — in that language's own script, spelled the way they are pronounced in that language.
Examples (Hindi): "Pantoprazole 40 mg" → "पैंटोप्राज़ोल 40 मिलीग्राम"; "Dolo 650" → "डोलो 650"; "ORS" → "ओ आर एस".
Write units as full words, never abbreviated (Telugu "మిల్లీగ్రాములు", not "మి.గ్రా").
Change nothing else: keep every other word, every number (as digits) and the order exactly.
Output JSON: { "text": string }`;

const cache = new Map<string, Promise<string>>();
const latin = /[A-Za-z]/;
const digits = (s: string) => (s.match(/\d+/g) ?? []).join(',');

function canUseLlm(): boolean {
  const l = (process.env.LLM_PROVIDER || 'auto').trim();
  return (l === 'auto' || l === 'openai') && isKeySet('OPENAI_API_KEY');
}

/** The copy of `text` to send to the voice for `language` (e.g. hi-IN). Never throws. */
export async function speakableText(text: string, language: string): Promise<string> {
  if (language === 'en-IN') return speakableEnglish(text);
  if (!latin.test(text) || !canUseLlm()) return text;
  const key = `${language}|${text}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = (async () => {
      try {
        const r = await providers.llm().json({
          tier: 'smart',
          effort: 'minimal',
          system: SPEAKABLE,
          user: `LANGUAGE: ${language}\nTEXT:\n${text}`,
          schema: z.object({ text: z.string() }),
          maxTokens: 2000,
        });
        const out = r.text.trim();
        // Same numbers in the same order, and it must not be empty: otherwise speak the original.
        return out && digits(out) === digits(text) ? out : text;
      } catch {
        return text;
      }
    })();
    cache.set(key, pending);
  }
  return pending;
}
