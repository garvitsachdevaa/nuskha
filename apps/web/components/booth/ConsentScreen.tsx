'use client';
import { useState } from 'react';
import { postConsent } from './api';
import { useBoothI18n } from './i18n-context';
import { BigButton, BilingualPrompt } from './ui';
import { EN_MESSAGES as en } from '@nuskha/i18n';

/**
 * Start-of-session consent (R12). We now collect ONLY `DATA` here — the smallest
 * mandatory consent needed to process speech. SHARE_DOCTOR / CALLS / RADAR / VIDEO
 * are collected by FinalConsentScreen just before the case is submitted. This saves
 * a sick patient from tapping four screens before describing their problem.
 */
export function ConsentScreen({
  sessionId,
  onDone,
  onEnded,
}: {
  sessionId: string;
  onDone: () => void;
  onEnded: () => void;
}) {
  const i18n = useBoothI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patientText =
    (i18n.tree.consent as Record<string, Record<string, string> | undefined>)['DATA']?.v1 ??
    en.consent.DATA.v1;
  const englishText = en.consent.DATA.v1;

  async function respond(granted: boolean) {
    setBusy(true);
    setError(null);
    const r = await postConsent(sessionId, { type: 'DATA', granted, capturedVia: 'BUTTON' });
    setBusy(false);
    if (!r.ok) {
      setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
      return;
    }
    if (r.data.ended) {
      onEnded();
      return;
    }
    onDone();
  }

  return (
    <main className="mx-auto flex min-h-[80vh] w-full max-w-3xl flex-col items-center justify-center gap-10 p-8">
      <BilingualPrompt primary={patientText} english={englishText} className="max-w-2xl" />
      <div className="grid w-full grid-cols-2 gap-6">
        <BigButton onClick={() => respond(true)} variant="yes" disabled={busy || i18n.loading}>
          ✅ {i18n.t('booth.yes')}
        </BigButton>
        <BigButton onClick={() => respond(false)} variant="no" disabled={busy || i18n.loading}>
          ❌ {i18n.t('booth.no')}
        </BigButton>
      </div>
      <p className="text-sm text-neutral-500">
        DATA (required){i18n.source === 'translated' ? ' · auto-translated' : ''}
      </p>
      {error ? <p className="text-lg text-red-600">{error}</p> : null}
    </main>
  );
}
