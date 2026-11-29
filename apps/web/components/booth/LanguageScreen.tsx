'use client';
// First kiosk screen: pick a language (spec §4.2 kiosk variant). The greeting rotates through the
// suggested languages (shown, and spoken once the screen is unlocked by a tap). No codes, no dev notes.
import { useEffect, useState } from 'react';
import { MessageCircleQuestion } from 'lucide-react';
import type { LangCode } from '@nuskha/contracts';
import { boothText } from '@nuskha/i18n';
import { langMeta, type LangMeta } from '@nuskha/i18n/lang-meta';
import { orderLanguages, regionSuggestions } from '@/components/shared/language/order';
import { langAttrs } from '@/components/shared/text';
import { cn } from '@/lib/cn';
import { setLanguage } from './api';
import { markUnlocked } from './audio';
import { useKiosk } from './kiosk/KioskContext';
import { OperatorError } from './kiosk/parts';

const REGION = 'TS'; // booth region (Telangana pilot)

export function LanguageScreen({ sessionId, onPicked }: { sessionId: string; onPicked: (lang: LangCode) => void }) {
  const { setOperatorNote } = useKiosk();
  const suggestedCodes = regionSuggestions(REGION);
  const { suggested, rest } = orderLanguages({ suggested: suggestedCodes, variant: 'kiosk' });
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const greetLang = suggested[i % suggested.length]?.code ?? 'en-IN';

  useEffect(() => {
    const id = setInterval(() => setI((x) => x + 1), 3500);
    return () => clearInterval(id);
  }, []);

  async function pick(m: LangMeta) {
    markUnlocked();
    setBusy(m.code);
    setError(null);
    const r = await setLanguage(sessionId, m.code as LangCode);
    setBusy(null);
    if (r.ok) onPicked(m.code as LangCode);
    else setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
  }

  const tile = (m: LangMeta, big: boolean) => (
    <button
      key={m.code}
      type="button"
      onClick={() => void pick(m)}
      disabled={!!busy}
      className={cn(
        'flex flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-ink-300 bg-card px-3 text-center hover:border-primary disabled:opacity-60',
        big ? 'min-h-28' : 'min-h-[76px]',
        busy === m.code && 'border-primary bg-primary-subtle',
      )}
    >
      <span {...langAttrs(m.code)} className={cn('font-semibold', big ? 'text-h1' : 'text-h3')}>
        {m.endonym}
      </span>
      <span lang="en" className="text-small text-muted-foreground">
        {m.englishName}
      </span>
    </button>
  );

  return (
    <div className="flex w-full max-w-6xl flex-col gap-6">
      <h1 {...langAttrs(greetLang)} className="min-h-[3.5rem] text-center text-prompt font-semibold" aria-live="polite">
        {boothText(greetLang, 'booth.greeting')}
      </h1>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-4">{suggested.map((m) => tile(m, true))}</div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-3">
        {rest.map((m) => tile(m, false))}
        <button
          type="button"
          onClick={() => setOperatorNote('Patient needs another language: use the operator drawer to restart, or assist in the closest language.')}
          className="flex min-h-[76px] items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ink-400 bg-card px-3 text-center text-body font-medium hover:border-primary"
        >
          <MessageCircleQuestion aria-hidden className="size-6 shrink-0" />
          <span lang="en">{boothText('en-IN', 'booth.otherLanguage')}</span>
        </button>
      </div>
      {error && <OperatorError>{error}</OperatorError>}
      <span className="sr-only" lang="en">
        {langMeta(greetLang).englishName}
      </span>
    </div>
  );
}
