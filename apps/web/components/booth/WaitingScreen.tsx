'use client';
// Waiting for the doctor: a calm full card (localised, spoken), ETA in minutes, and a doctor question
// takes over the screen with a tap-to-talk VoiceOrb and a "sent" confirmation.
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Stethoscope } from 'lucide-react';
import { ROOMS } from '@nuskha/contracts';
import { useRealtime } from '@/components/useRealtime';
import { ErrorState } from '@/components/shared/states';
import { postAnswer, submitCase } from './api';
import { useBoothI18n } from './i18n-context';
import { useKiosk, useSpeakOnce } from './kiosk/KioskContext';
import { Prompt } from './kiosk/parts';
import { VoiceOrb } from './kiosk/VoiceOrb';

type DoctorQ = { qaId: string; text: string; audioUrl: string };

export function WaitingScreen({ sessionId, state, onRxReady }: { sessionId: string; state: string; onRxReady: () => void }) {
  const { t } = useBoothI18n();
  const { playUrl, setOperatorNote } = useKiosk();
  const [eta, setEta] = useState<number | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(state !== 'CASE_SUBMITTED');
  const [question, setQuestion] = useState<DoctorQ | null>(null);
  const [answer, setAnswer] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [attempt, setAttempt] = useState(0);
  const submitting = useRef(false);

  useSpeakOnce(question ? null : `${t('booth.waiting.title')} ${t('booth.waiting.stay')}`, submitted);

  useEffect(() => {
    if (state !== 'CASE_SUBMITTED' || submitting.current) return;
    submitting.current = true;
    void submitCase(sessionId).then((r) => {
      submitting.current = false;
      if (!r.ok) return setSubmitError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
      setSubmitError(null);
      setSubmitted(true);
      setEta(r.data.etaMinutes);
      setOperatorNote(`Case sent: ${r.data.urgency.toLowerCase()} · ${r.data.specialty}`);
    });
  }, [sessionId, state, attempt, setOperatorNote]);

  useRealtime(ROOMS.booth(sessionId), {
    'booth:wait_estimate': (p: { minutes: number }) => setEta(p.minutes),
    'doctor:question': async (p: DoctorQ) => {
      setAnswer('idle');
      setQuestion(p);
      if (p.audioUrl) await playUrl(p.audioUrl);
    },
    'rx:ready': (p: { prescriptionId: string; printUrl: string }) => {
      printInBackground(p.printUrl, () => setOperatorNote(`Printing failed. Open ${p.printUrl} to print.`));
      onRxReady();
    },
  });

  async function sendAnswer(blob: Blob) {
    if (!question) return;
    setAnswer('sending');
    const r = await postAnswer(sessionId, question.qaId, blob);
    if (r.ok) {
      setAnswer('sent');
      setQuestion(null);
    } else {
      setAnswer('failed'); // shown to the patient too, not only in the operator drawer
      setOperatorNote(`Answer upload failed: ${'keyNotSet' in r ? `key not set ${r.keyNotSet.key}` : r.error}. Ask the patient to answer again.`);
    }
  }

  if (submitError) {
    return (
      <ErrorState
        className="w-full max-w-2xl"
        title={t('booth.error')}
        body={<span lang="en">Submitting the case failed: {submitError}</span>}
        retryLabel="Retry"
        onRetry={() => {
          setSubmitError(null);
          setAttempt((a) => a + 1);
        }}
      />
    );
  }

  if (question) {
    return (
      <div className="flex w-full max-w-4xl flex-col items-center gap-8">
        <span className="inline-flex items-center gap-2 text-title font-semibold text-secondary-foreground">
          <Stethoscope aria-hidden className="size-6" />
          {t('booth.waiting.doctorAsking')}
        </span>
        <Prompt text={question.text} />
        <VoiceOrb onAudio={(b) => void sendAnswer(b)} busy={answer === 'sending'} />
        {answer === 'failed' && (
          <p role="alert" className="max-w-2xl rounded-lg border border-priority-border bg-priority-bg px-5 py-3 text-center text-title font-semibold">
            {t('booth.waiting.answerFailed')}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-6 text-center">
      <div className="flex size-28 items-center justify-center rounded-full bg-primary-subtle">
        <Stethoscope aria-hidden className="size-14 text-primary" strokeWidth={1.5} />
      </div>
      <h1 className="text-prompt font-semibold">{t('booth.waiting.title')}</h1>
      {eta !== null && <p className="text-h2 font-semibold text-link">{t('booth.waiting.eta', { n: eta })}</p>}
      <p className="text-h3 text-secondary-foreground">{t('booth.waiting.stay')}</p>
      {answer === 'sent' && (
        <p role="status" className="inline-flex items-center gap-2 rounded-full bg-success-bg px-4 py-2 text-title text-success">
          <CheckCircle2 aria-hidden className="size-5" />
          {t('booth.waiting.sent')}
        </p>
      )}
    </div>
  );
}

/** Print the prescription without opening a new tab on the kiosk (hidden iframe; its page auto-prints). */
function printInBackground(url: string, onFail: () => void) {
  try {
    const f = document.createElement('iframe');
    f.style.position = 'fixed';
    f.style.width = '0';
    f.style.height = '0';
    f.style.border = '0';
    f.src = url;
    f.onerror = onFail;
    document.body.appendChild(f);
    setTimeout(() => f.remove(), 120_000);
  } catch {
    onFail();
  }
}
