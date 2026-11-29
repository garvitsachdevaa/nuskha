'use client';
import { useState } from 'react';
import { postConsent, type ConsentType } from './api';
import { useBoothI18n } from './i18n-context';
import { BigButton, BilingualPrompt } from './ui';
import { EN_MESSAGES as en } from '@nuskha/i18n';

/**
 * Post-questionnaire consent — the second half of R12. We ask SHARE_DOCTOR (required for
 * the doctor to route the case), then the optional CALLS and RADAR consents. VIDEO is
 * only prompted by the doctor if they want to flip the consult mode.
 */
const FLOW: { type: ConsentType; required: boolean }[] = [
  { type: 'SHARE_DOCTOR', required: true },
  { type: 'CALLS', required: false },
  { type: 'RADAR', required: false },
];

export function FinalConsentScreen({
  sessionId,
  onDone,
  onShareRefused,
}: {
  sessionId: string;
  onDone: () => void;
  /** Patient refused to share with a doctor — no routing possible. Caller decides what to do. */
  onShareRefused: () => void;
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
    if (cur.type === 'SHARE_DOCTOR' && !granted) {
      onShareRefused();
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
        {cur.required ? ' (required to share with a doctor)' : ' (optional)'}
      </p>
      {error ? <p className="text-lg text-red-600">{error}</p> : null}
    </main>
  );
}
