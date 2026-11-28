'use client';
import { useMemo, useState } from 'react';
import { LANG_NAMES, LANGS, type LangCode } from '@nuskha/contracts';
import { boothText } from '@nuskha/i18n';
import { setLanguage } from './api';
import { markUnlocked } from './audio';
import { BigButton } from './ui';

// Keep Telugu / Hindi / English visually prominent (Shubham's demo story), but every
// Eighth Schedule language is equally selectable. Non-demo languages use AI-draft
// translations — each JSON file carries a `_note` field flagging native-speaker review.
const PRIMARY: LangCode[] = ['te-IN', 'hi-IN', 'en-IN'];

function partitionLangs() {
  const primary = PRIMARY;
  const secondary = LANGS.filter((l) => !PRIMARY.includes(l));
  return { primary, secondary };
}

export function LanguagePicker({
  sessionId,
  onPicked,
}: {
  sessionId: string;
  onPicked: (lang: LangCode) => void;
}) {
  const { primary, secondary } = useMemo(partitionLangs, []);
  const [busy, setBusy] = useState<LangCode | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(lang: LangCode) {
    markUnlocked();
    setBusy(lang);
    setError(null);
    const r = await setLanguage(sessionId, lang);
    setBusy(null);
    if (r.ok) onPicked(lang);
    else if ('keyNotSet' in r) setError(`Key not set: ${r.keyNotSet.key}`);
    else setError(r.error);
  }

  return (
    <main className="mx-auto flex min-h-[80vh] w-full max-w-5xl flex-col items-center gap-8 p-6 sm:p-10">
      <p className="text-center text-3xl font-semibold leading-tight">
        {boothText('en-IN', 'booth.greeting')}
      </p>

      <section className="w-full">
        <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-3">
          {primary.map((lang) => (
            <BigButton
              key={lang}
              onClick={() => pick(lang)}
              disabled={busy !== null}
              variant="primary"
              className="aspect-[4/3] flex flex-col items-center justify-center gap-2"
            >
              <span className="text-5xl">{LANG_NAMES[lang]}</span>
              <span className="text-sm font-normal opacity-80">{lang}</span>
            </BigButton>
          ))}
        </div>
      </section>

      {secondary.length > 0 ? (
        <section className="w-full space-y-3">
          <p className="text-center text-sm text-neutral-500">
            More Indian languages — hand-translated drafts, kept per language (R12 review pending).
          </p>
          <div className="grid w-full grid-cols-3 gap-3 sm:grid-cols-5">
            {secondary.map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => pick(lang)}
                disabled={busy !== null}
                className={`rounded-xl border border-neutral-200 bg-white px-3 py-5 text-center hover:border-blue-400 hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-300 disabled:opacity-50 ${
                  busy === lang ? 'ring-4 ring-blue-300' : ''
                }`}
              >
                <span className="block text-2xl">{LANG_NAMES[lang]}</span>
                <span className="block text-xs text-neutral-400">{lang}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {error ? <p className="text-lg text-red-600">{error}</p> : null}
    </main>
  );
}
