import { LANG_META, type LangMeta } from '@nuskha/i18n/lang-meta';

/**
 * Picker order: suggestions first (saved language, booth-detected, region default), then the rest.
 * Kiosk: by number of speakers (non-readers recognise big languages first, never alphabetical English).
 * Patient / desktop: by English name (searchable lists).
 */
export function orderLanguages({ suggested, variant }: { suggested: string[]; variant: 'kiosk' | 'patient' | 'desktop' }) {
  const seen = new Set<string>();
  const sugg: LangMeta[] = [];
  for (const code of suggested) {
    const m = LANG_META[code];
    if (m && !seen.has(code)) {
      seen.add(code);
      sugg.push(m);
    }
  }
  const rest = Object.values(LANG_META)
    .filter((m) => !seen.has(m.code))
    .sort((a, b) => (variant === 'kiosk' ? b.speakersM - a.speakersM : a.englishName.localeCompare(b.englishName)));
  return { suggested: sugg, rest };
}

/** Region defaults, e.g. TS → te, ur, hi, en. */
export const regionSuggestions = (region: string) =>
  Object.values(LANG_META)
    .filter((m) => m.regions.includes(region))
    .sort((a, b) => b.speakersM - a.speakersM)
    .map((m) => m.code);
