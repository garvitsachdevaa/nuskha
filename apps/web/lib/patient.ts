// Patient app (PWA) page helpers. OWNER: Garvit.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { patientProfile } from '@nuskha/domain';
import { t as translate, uiLang, type MessageKey, type MessageLang } from '@nuskha/i18n';
import { getSession } from './auth';

export const LANG_COOKIE = 'nuskha_lang';

/** Logged-in patient + UI language (their choice in the app, else their preferred language). */
export async function patientPage() {
  const s = await getSession();
  if (!s || s.kind !== 'patient') redirect('/login?next=/patient');
  const me = await patientProfile(s.patientId);
  if (!me) redirect('/login?next=/patient');
  const lang: MessageLang = uiLang((await cookies()).get(LANG_COOKIE)?.value ?? me.preferredLanguage);
  const t = (key: MessageKey, vars?: Record<string, string | number>) => translate(lang, key, vars);
  return { patientId: me.id, name: me.name, lang, t };
}

const TZ = 'Asia/Kolkata';
export const fmtDate = (d: Date, lang: string) => d.toLocaleDateString(lang, { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' });
export const fmtDateTime = (d: Date, lang: string) =>
  d.toLocaleString(lang, { timeZone: TZ, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
/** "HH:MM" (24h) → e.g. "8:00 am" in the patient's language. */
export const fmtHHMM = (hhmm: string, lang: string) =>
  new Date(Date.UTC(2000, 0, 1, Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5)))).toLocaleTimeString(lang, {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
  });
