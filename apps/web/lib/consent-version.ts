import { langMeta } from '@nuskha/i18n/lang-meta';

/**
 * R12: the consent record must say which text the patient agreed to. Reviewed languages use the
 * reviewed v1 wording; AI-draft languages are recorded as v1-draft (operator-assisted, with the
 * reviewed text shown alongside) so they are never mistaken for reviewed consent.
 */
export function consentTextVersion(lang: string): 'v1' | 'v1-draft' {
  return langMeta(lang).status === 'reviewed' ? 'v1' : 'v1-draft';
}
