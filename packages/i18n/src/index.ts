import as from './as.json';
import bn from './bn.json';
import brx from './brx.json';
import doi from './doi.json';
import en from './en.json';
import gu from './gu.json';
import hi from './hi.json';
import kn from './kn.json';
import kok from './kok.json';
import ks from './ks.json';
import mai from './mai.json';
import ml from './ml.json';
import mni from './mni.json';
import mr from './mr.json';
import ne from './ne.json';
import or from './or.json';
import pa from './pa.json';
import sa from './sa.json';
import sat from './sat.json';
import sd from './sd.json';
import ta from './ta.json';
import te from './te.json';
import ur from './ur.json';

// Every language a patient can pick at the booth has a JSON file here. Hindi/Telugu/English
// are hand-authored for the demo. The other 20 (Eighth Schedule languages) are AI-generated
// first drafts — each file carries a top-level `_note` warning native-speaker review is needed
// before production use. R12 (legally-binding consent wording) applies to every language.
export const messages = {
  'as-IN': as,
  'bn-IN': bn,
  'brx-IN': brx,
  'doi-IN': doi,
  'en-IN': en,
  'gu-IN': gu,
  'hi-IN': hi,
  'kn-IN': kn,
  'kok-IN': kok,
  'ks-IN': ks,
  'mai-IN': mai,
  'ml-IN': ml,
  'mni-IN': mni,
  'mr-IN': mr,
  'ne-IN': ne,
  'or-IN': or,
  'pa-IN': pa,
  'sa-IN': sa,
  'sat-IN': sat,
  'sd-IN': sd,
  'ta-IN': ta,
  'te-IN': te,
  'ur-IN': ur,
} as const;
export type MessageLang = keyof typeof messages;
export const UI_LANGS = Object.keys(messages) as MessageLang[];

export { en as EN_MESSAGES };
export type StringTree = typeof en;

export * from './lang-meta';
import { REVIEWED_LANGS } from './lang-meta';

/** Has a static JSON string file (all 23). Reviewed or not: see LANG_META.status. */
export function hasStaticStrings(lang: string): boolean {
  return (UI_LANGS as readonly string[]).includes(lang);
}

/** Hand-authored and reviewed (te, hi, en). The other 20 are AI drafts awaiting native-speaker review. */
export const FULLY_SUPPORTED_LANGS = REVIEWED_LANGS as MessageLang[];
export function isFullySupported(lang: string): boolean {
  return (FULLY_SUPPORTED_LANGS as readonly string[]).includes(lang);
}

export const CONSENT_TYPES = ['DATA', 'SHARE_DOCTOR', 'CALLS', 'RADAR', 'VIDEO'] as const;
export type ConsentKind = (typeof CONSENT_TYPES)[number];

/**
 * Consent wording shown/spoken to the patient (R12). Returns null for languages
 * whose consent text has not yet been reviewed — callers must refuse to proceed
 * instead of silently falling back to English for a non-English-speaking patient.
 */
export function consentText(lang: string, type: ConsentKind, version = 'v1'): string | null {
  // Only `consent` is read here; languages differ in which other sections they have (e.g. `patient`).
  const m = (messages as unknown as Record<string, { consent: Record<string, unknown> } | undefined>)[lang];
  if (!m) return null;
  const byVersion = m.consent[type] as Record<string, string> | undefined;
  return byVersion?.[version] ?? null;
}

/** Dotted keys of a nested string object, e.g. "patient.today.title". */
type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];
export type MessageKey = Leaves<typeof en>;

/** UI language for a BCP-47 code: falls back to English when we have no strings for that language. */
export const uiLang = (lang: string | null | undefined): MessageLang =>
  lang && lang in messages ? (lang as MessageLang) : 'en-IN';

function lookup(obj: unknown, key: string): string | undefined {
  let cur: unknown = obj;
  for (const part of key.split('.')) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return typeof cur === 'string' ? cur : undefined;
}

/**
 * Patient-app strings: translate with {var} placeholders. Missing in that language → English → the key.
 * (Languages beyond hi/te/en have no `patient.*` strings yet, so they show English for now.)
 */
export function t(lang: string, key: MessageKey, vars: Record<string, string | number> = {}): string {
  const raw = lookup(messages[uiLang(lang)], key) ?? lookup(en, key) ?? key;
  return raw.replace(/\{(\w+)\}/g, (_, v: string) => (v in vars ? String(vars[v]) : `{${v}}`));
}

/**
 * Deep-pick a booth string by dotted key (e.g. "booth.emergency.title"). Falls back to English
 * and finally to the key itself, so a missing translation shows up visibly rather than crashing.
 * Interpolation: pass `{ value: 'Shubham' }` to fill `{value}` placeholders.
 */
export function boothText(
  lang: string,
  path: string,
  vars: Record<string, string | number> = {},
): string {
  const dig = (obj: unknown): string | null => {
    let cur: unknown = obj;
    for (const part of path.split('.')) {
      if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
        cur = (cur as Record<string, unknown>)[part];
      } else return null;
    }
    return typeof cur === 'string' ? cur : null;
  };
  const chosen = (messages as Record<string, unknown>)[lang];
  const raw = dig(chosen) ?? dig(en) ?? path;
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
}
