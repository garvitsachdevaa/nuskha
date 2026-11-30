import { LANGS, type LangCode } from '@nuskha/contracts';

const isLangCode = (x: string): x is LangCode => (LANGS as readonly string[]).includes(x);

/**
 * The language to use with the patient for a visit: the one they chose at the booth for that visit,
 * else their saved preference, else Hindi. (A patient saved as Telugu who chose Hindi today hears Hindi.)
 */
export function visitLanguage(visit: string | null | undefined, preferred: string | null | undefined): LangCode {
  if (visit && isLangCode(visit)) return visit;
  if (preferred && isLangCode(preferred)) return preferred;
  return 'hi-IN';
}
