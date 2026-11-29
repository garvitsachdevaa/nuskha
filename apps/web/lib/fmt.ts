// OWNER: Garvit. One formatter for clinical numbers (spec §4.4, R9). Dates, times, doses and durations
// always use Latin digits (0-9) and India time, whatever the patient's language: a pharmacist or doctor
// must be able to read them. Month and weekday names may be localised; digits never are.
const TZ = 'Asia/Kolkata';

function locale(lang: string): string {
  const tag = `${lang}-u-nu-latn`;
  try {
    // Throws RangeError for malformed tags; unsupported-but-valid tags fall back inside Intl.
    new Intl.DateTimeFormat(tag);
    return tag;
  } catch {
    return 'en-IN-u-nu-latn';
  }
}

const dtf = (lang: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(lang), { timeZone: TZ, ...opts });

/** 30 November 2026 */
export const fmtDate = (d: Date, lang = 'en-IN') => dtf(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(d);

/** 30 Nov */
export const fmtDateShort = (d: Date, lang = 'en-IN') => dtf(lang, { day: 'numeric', month: 'short' }).format(d);

/** 8:35 am (IST) */
export const fmtTime = (d: Date, lang = 'en-IN') => dtf(lang, { hour: 'numeric', minute: '2-digit' }).format(d);

/** 30 Nov, 8:35 am (IST) */
export const fmtDateTime = (d: Date, lang = 'en-IN') =>
  dtf(lang, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(d);

/** "08:30" (24h, a stored slot time) → "8:30 am" in the patient's language, Latin digits. */
export const fmtHHMM = (hhmm: string, lang = 'en-IN') =>
  new Intl.DateTimeFormat(locale(lang), { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).format(
    new Date(Date.UTC(2000, 0, 1, Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5)))),
  );

/** "in 23 hours" / "12 minutes ago", Latin digits. */
export function fmtRel(d: Date, now: Date = new Date(), lang = 'en-IN'): string {
  const diffMin = Math.round((d.getTime() - now.getTime()) / 60_000);
  const rtf = new Intl.RelativeTimeFormat(locale(lang), { numeric: 'auto' });
  if (Math.abs(diffMin) < 60) return rtf.format(diffMin, 'minute');
  const diffH = Math.round(diffMin / 60);
  if (Math.abs(diffH) < 48) return rtf.format(diffH, 'hour');
  return rtf.format(Math.round(diffH / 24), 'day');
}

/** Compact duration for staff UIs: "12m", "1h 05m". */
export function fmtDuration(ms: number): string {
  const m = Math.max(0, Math.round(Math.abs(ms) / 60_000));
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}
