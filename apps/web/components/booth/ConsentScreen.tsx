'use client';
// Consent (R12): the exact versioned text, shown and spoken, one type at a time.
// Two phases so a sick patient reaches the voice loop fast:
//  start → DATA only (needed to process speech; refusing ends the session)
//  final → SHARE_DOCTOR (required to route to a doctor), then optional CALLS and RADAR, just before submit.
// /submit still gates on DATA + SHARE_DOCTOR, so the final phase cannot be skipped.
// Yes and No have EQUAL weight (critic A4: no nudging). AI-draft languages: the reviewed English text is
// shown too and the operator confirms they explained it → recorded as OPERATOR_ASSISTED / v1-draft.
import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { EN_MESSAGES as en } from '@nuskha/i18n';
import { langMeta } from '@nuskha/i18n/lang-meta';
import { Button } from '@/components/ui/button';
import { Stepper } from '@/components/shared/Stepper';
import { ConsentCalls, ConsentData, ConsentDoctor, ConsentMap } from '@/components/shared/pictograms';
import { postConsent, type ConsentType } from './api';
import { useBoothI18n } from './i18n-context';
import { useBack, useKiosk, useSpeakOnce } from './kiosk/KioskContext';
import { OperatorError } from './kiosk/parts';

type Step = { type: Exclude<ConsentType, 'VIDEO'>; required: boolean; Icon: typeof ConsentData };
const FLOWS: Record<'start' | 'final', Step[]> = {
  start: [{ type: 'DATA', required: true, Icon: ConsentData }],
  final: [
    { type: 'SHARE_DOCTOR', required: true, Icon: ConsentDoctor },
    { type: 'CALLS', required: false, Icon: ConsentCalls },
    { type: 'RADAR', required: false, Icon: ConsentMap },
  ],
};

export function ConsentScreen({
  sessionId,
  phase = 'start',
  onDone,
  onEnded,
}: {
  sessionId: string;
  phase?: 'start' | 'final';
  onDone: () => void | Promise<void>;
  /** DATA refused (start) or SHARE_DOCTOR refused (final): the case cannot go to a doctor. */
  onEnded: () => void;
}) {
  const FLOW = FLOWS[phase];
  const i18n = useBoothI18n();
  const { lang } = useKiosk();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [explained, setExplained] = useState(false);
  const draft = langMeta(lang).status !== 'reviewed';

  const cur = FLOW[step]!;
  const patientText = (i18n.tree.consent as Record<string, Record<string, string> | undefined>)[cur.type]?.v1 ?? en.consent[cur.type].v1;
  const englishText = en.consent[cur.type].v1;
  const title = i18n.t(`booth.consentTitle.${cur.type}`);

  useSpeakOnce(`${title}. ${patientText}`);
  useBack(step > 0 ? () => { setStep(step - 1); setExplained(false); } : null);

  async function respond(granted: boolean) {
    setBusy(true);
    setError(null);
    const r = await postConsent(sessionId, { type: cur.type, granted, capturedVia: draft ? 'OPERATOR_ASSISTED' : 'BUTTON' });
    setBusy(false);
    if (!r.ok) return setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
    if (r.data.ended || (cur.type === 'SHARE_DOCTOR' && !granted)) return onEnded();
    setExplained(false);
    if (step < FLOW.length - 1) setStep(step + 1);
    else {
      setBusy(true);
      await onDone();
      setBusy(false);
    }
  }

  const blocked = busy || i18n.loading || (draft && !explained);

  return (
    <div className="flex w-full max-w-4xl flex-col items-center gap-6">
      {FLOW.length > 1 && <Stepper variant="dots" current={step} steps={FLOW.map(() => ({ label: '' }))} srLabel={(n, total) => i18n.t('booth.stepOf', { n, total })} />}
      <div className="flex w-full flex-col items-center gap-4 rounded-xl border border-border bg-card p-6 text-center sm:p-8">
        <cur.Icon title={title} size={64} className="text-primary" />
        <h1 className="text-h1 font-semibold">{title}</h1>
        <p className="max-w-3xl text-h3">{patientText}</p>
        <p className="text-body font-medium text-secondary-foreground">{cur.required ? i18n.t('booth.consentRequired') : i18n.t('booth.consentOptional')}</p>
        {draft && (
          <div lang="en" dir="ltr" className="w-full rounded-lg bg-muted p-4 text-start">
            <p className="text-small font-semibold text-secondary-foreground">Reviewed English text (operator: explain this in the patient&apos;s language)</p>
            <p className="mt-1 text-body">{englishText}</p>
            <label className="mt-3 flex items-center gap-3 text-body font-medium">
              <input type="checkbox" className="size-6 accent-[var(--primary)]" checked={explained} onChange={(e) => setExplained(e.target.checked)} />
              Consent explained by operator
            </label>
          </div>
        )}
      </div>
      {/* Pinned so long consent text (e.g. Urdu Nastaliq) never pushes the answer below the fold. */}
      <div className="sticky bottom-0 grid w-full grid-cols-2 gap-4 bg-background pt-2 pb-1">
        <Button size="kiosk" variant="secondary" className="border-2 border-foreground" onClick={() => void respond(true)} disabled={blocked}>
          <Check aria-hidden strokeWidth={3} />
          {i18n.t('booth.yes')}
        </Button>
        <Button size="kiosk" variant="secondary" className="border-2 border-foreground" onClick={() => void respond(false)} disabled={blocked}>
          <X aria-hidden strokeWidth={3} />
          {i18n.t('booth.no')}
        </Button>
      </div>
      {error && <OperatorError>{error}</OperatorError>}
    </div>
  );
}
