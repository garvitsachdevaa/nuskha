import en from './en.json';
import hi from './hi.json';
import te from './te.json';

export const messages = { 'en-IN': en, 'hi-IN': hi, 'te-IN': te } as const;
export type MessageLang = keyof typeof messages;
export const UI_LANGS = Object.keys(messages) as MessageLang[];

export const CONSENT_TYPES = ['DATA', 'SHARE_DOCTOR', 'CALLS', 'RADAR', 'VIDEO'] as const;
export type ConsentKind = (typeof CONSENT_TYPES)[number];

/**
 * Consent wording shown/spoken to the patient (R12). Falls back to English for languages
 * without a translation yet (e.g. ta-IN). Returns null for an unknown text version.
 */
export function consentText(lang: string, type: ConsentKind, version = 'v1'): string | null {
  const m = (messages as Record<string, typeof en>)[lang] ?? en;
  const byVersion = m.consent[type] as Record<string, string> | undefined;
  return byVersion?.[version] ?? null;
}

/** Dotted keys of a nested string object, e.g. "patient.today.title". */
type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];
export type MessageKey = Leaves<typeof en>;

/** UI language for a BCP-47 code: falls back to English when we have no strings (e.g. ta-IN). */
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

/** Translate with {var} placeholders. Missing in that language → English → the key itself. */
export function t(lang: string, key: MessageKey, vars: Record<string, string | number> = {}): string {
  const raw = lookup(messages[uiLang(lang)], key) ?? lookup(en, key) ?? key;
  return raw.replace(/\{(\w+)\}/g, (_, v: string) => (v in vars ? String(vars[v]) : `{${v}}`));
}
