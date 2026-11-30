// Patient app (PWA) page helpers. OWNER: Garvit.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { patientProfile } from '@nuskha/domain';
import { t as translate, uiLang, type MessageKey, type MessageLang } from '@nuskha/i18n';
import { getSession } from './auth';

export const LANG_COOKIE = 'nuskha_lang';

/** Logged-in patient + UI language (their choice in the app, else their preferred language). */
export async function patientPage() {
  const s = await getSession('patient');
  if (!s || s.kind !== 'patient') redirect('/login?next=/patient');
  const me = await patientProfile(s.patientId);
  if (!me) redirect('/login?next=/patient');
  const lang: MessageLang = uiLang((await cookies()).get(LANG_COOKIE)?.value ?? me.preferredLanguage);
  const t = (key: MessageKey, vars?: Record<string, string | number>) => translate(lang, key, vars);
  return { patientId: me.id, name: me.name, lang, t };
}

// Latin digits + IST for every clinical date/time (spec §4.4). Same signatures as before.
export { fmtDate, fmtDateTime, fmtHHMM } from './fmt';
