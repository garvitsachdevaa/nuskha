'use client';
import { useState } from 'react';
import { postConsent, type ConsentType } from './api';
import { useBoothI18n } from './i18n-context';
import { BigButton, BilingualPrompt } from './ui';
import { EN_MESSAGES as en } from '@nuskha/i18n';

// Mandatory first, then optional. Each step shows the exact text the patient agreed to (R12).
const FLOW: { type: ConsentType; required: boolean }[] = [
  { type: 'DATA', required: true },
  { type: 'SHARE_DOCTOR', required: true },
  { type: 'CALLS', required: false },
  { type: 'RADAR', required: false },
];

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
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cur = FLOW[step]!;
  const patientText =
    (i18n.tree.consent as Record<string, Record<string, string> | undefined>)[cur.type]?.v1 ??
    en.consent[cur.type].v1;
  const englishText = en.consent[cur.type].v1;

  async function respond(granted: boolean) {
    setBusy(true);
    setError(null);
    const r = await postConsent(sessionId, { type: cur.type, granted, capturedVia: 'BUTTON' });
    setBusy(false);
    if (!r.ok) {
      setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
      return;
    }
    if (r.data.ended) {
      onEnded();
      return;
    }
    if (
      r.data.granted?.DATA &&
      r.data.granted?.SHARE_DOCTOR &&
      step >= FLOW.findIndex((f) => f.type === 'SHARE_DOCTOR')
    ) {
      if (step < FLOW.length - 1) setStep(step + 1);
      else onDone();
      return;
    }
    if (step < FLOW.length - 1) setStep(step + 1);
    else onDone();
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
        Step {step + 1} / {FLOW.length} · {cur.type}
        {cur.required ? ' (required)' : ' (optional)'}
        {i18n.source === 'translated' ? ' · auto-translated' : ''}
      </p>
      {error ? <p className="text-lg text-red-600">{error}</p> : null}
    </main>
  );
}
