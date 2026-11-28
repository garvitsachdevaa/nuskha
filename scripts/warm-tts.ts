/**
 * Warm the TTS cache for every fixed booth prompt in the demo languages. Once run, the
 * first live patient turn pays no TTS latency for greetings, read-back prompts, the
 * vitals transition line, the emergency message, or the top-priority bank questions.
 *
 * Usage:
 *   pnpm tsx scripts/warm-tts.ts            # warm hi-IN, te-IN, en-IN
 *   pnpm tsx scripts/warm-tts.ts bn-IN      # warm specific language(s)
 *
 * Skips gracefully when TTS/translate providers have no key set. The cache files land
 * under $STORAGE_DIR/tts/ (D1's cachedTts wrapper).
 */
import type { LangCode } from '../packages/contracts/src/language';
import { isKeySet } from '../packages/providers/src/keys';
import { providers } from '../packages/providers/src/factory';
import { EN_MESSAGES } from '../packages/i18n/src/index';
import { BANKS } from '../packages/clinical/src/questions';

const DEFAULT_LANGS: LangCode[] = ['te-IN', 'hi-IN', 'en-IN'];

/** Flatten booth.* leaves into (lineId, text) pairs. */
function boothLines(): Array<{ id: string; text: string }> {
  const out: Array<{ id: string; text: string }> = [];
  function walk(obj: unknown, path: string[]) {
    if (typeof obj === 'string') {
      out.push({ id: path.join('.'), text: obj });
    } else if (obj && typeof obj === 'object') {
      for (const [k, v] of Object.entries(obj)) walk(v, [...path, k]);
    }
  }
  walk(EN_MESSAGES.booth, ['booth']);
  // Also the AI utterances the booth plays frequently.
  out.push({ id: 'ai.thankyou', text: 'Thank you.' });
  out.push({ id: 'ai.vitals_transition', text: 'The helper will now check your blood pressure and temperature.' });
  out.push({ id: 'ai.vitals_saved', text: 'Your readings are saved.' });
  out.push({ id: 'ai.emergency', text: 'Please stay seated. Help is being called now. The helper will call 108.' });
  return out;
}

/** The first N priority-1 questions per bank — most likely to be asked. */
function topBankQuestions(perBankLimit = 3): string[] {
  const out: string[] = [];
  for (const [, bank] of Object.entries(BANKS)) {
    const sorted = [...bank.questions].sort((a, b) => a.priority - b.priority);
    for (const q of sorted.slice(0, perBankLimit)) out.push(q.textEn);
  }
  return out;
}

async function warmLang(lang: LangCode): Promise<{ hits: number; misses: number; skipped: number }> {
  const stats = { hits: 0, misses: 0, skipped: 0 };
  const tts = providers.tts();
  const translate = providers.translate();

  const prompts = [...boothLines().map((l) => l.text), ...topBankQuestions()];

  for (const sourceEn of prompts) {
    // Translate first so TTS caches against the final patient-language text.
    let patient = sourceEn;
    if (lang !== 'en-IN') {
      try {
        patient = await translate.translate(sourceEn, { from: 'en-IN', to: lang });
      } catch {
        stats.skipped++;
        continue;
      }
    }
    try {
      await tts.tts(patient, { language: lang });
      stats.hits++;
    } catch (e) {
      stats.misses++;
      if (stats.misses === 1) {
        console.warn(`[${lang}] TTS failed:`, (e as Error).message);
      }
    }
  }
  return stats;
}

async function main() {
  const args = process.argv.slice(2);
  const langs = (args.length ? args : DEFAULT_LANGS) as LangCode[];

  if (!isKeySet('SARVAM_API_KEY') && !isKeySet('OPENAI_API_KEY') && !isKeySet('ELEVENLABS_API_KEY')) {
    console.error('No TTS key set (SARVAM_API_KEY / OPENAI_API_KEY / ELEVENLABS_API_KEY). Nothing to warm.');
    process.exitCode = 1;
    return;
  }

  for (const lang of langs) {
    console.log(`\n== ${lang} ==`);
    const stats = await warmLang(lang);
    console.log(
      `${lang}: wrote=${stats.hits}  failed=${stats.misses}  skipped-translate=${stats.skipped}`,
    );
  }
  console.log('\nDone. Live booth turns can now serve these prompts from storage/tts/ instantly.');
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
