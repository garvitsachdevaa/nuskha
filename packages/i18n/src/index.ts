import en from './en.json';
import hi from './hi.json';
import te from './te.json';

export const messages = { 'en-IN': en, 'hi-IN': hi, 'te-IN': te } as const;
export type MessageLang = keyof typeof messages;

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
