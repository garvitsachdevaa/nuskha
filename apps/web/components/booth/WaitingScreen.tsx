'use client';
import { useEffect, useRef, useState } from 'react';
import { ROOMS } from '@nuskha/contracts';
import { useRealtime } from '@/components/useRealtime';
import { postAnswer, submitCase } from './api';
import { playAudio } from './audio';
import { usePushToTalk } from './usePushToTalk';
import { useBoothText } from './i18n-context';
import { BigButton, BilingualPrompt } from './ui';

type DoctorQ = { qaId: string; text: string; audioUrl: string };

/**
 * Waiting for the doctor. Submits the case on mount (only once), then listens on the
 * booth realtime room for `booth:wait_estimate`, `doctor:question`, and `rx:ready`.
 */
export function WaitingScreen({
  sessionId,
  onRxReady,
  state,
}: {
  sessionId: string;
  state: string;
  onRxReady: () => void;
}) {
  const [eta, setEta] = useState<number | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [question, setQuestion] = useState<DoctorQ | null>(null);
  const submittingRef = useRef(false);

  const pleaseWait = useBoothText('booth.pleaseWait');
  const listening = useBoothText('booth.listening');
  const pressAndSpeak = useBoothText('booth.pressAndSpeak');

  // Submit once when first mounted in CASE_SUBMITTED state.
  useEffect(() => {
    if (state !== 'CASE_SUBMITTED' || submittingRef.current) return;
    submittingRef.current = true;
    void submitCase(sessionId).then((r) => {
      if (!r.ok) {
        setSubmitError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
      } else {
        setSubmitted(true);
        setEta(r.data.etaMinutes);
      }
    });
  }, [sessionId, state]);

  useRealtime(ROOMS.booth(sessionId), {
    'booth:wait_estimate': (p: { minutes: number }) => setEta(p.minutes),
    'doctor:question': async (p: DoctorQ) => {
      setQuestion(p);
      if (p.audioUrl) await playAudio(p.audioUrl);
    },
    'rx:ready': (p: { prescriptionId: string; printUrl: string }) => {
      window.open(p.printUrl, '_blank', 'noopener');
      onRxReady();
    },
  });

  const ptt = usePushToTalk({
    onAudio: async (blob) => {
      if (!question) return;
      const r = await postAnswer(sessionId, question.qaId, blob);
      if (r.ok) setQuestion(null);
    },
  });

  if (submitError) {
    return (
      <main className="mx-auto flex min-h-[80vh] w-full max-w-xl flex-col items-center justify-center gap-6 p-10 text-center">
        <p className="text-2xl text-red-600">Submit failed: {submitError}</p>
        <p className="text-neutral-500">Ask the operator to retry.</p>
      </main>
    );
  }

  if (!submitted) {
    return (
      <main className="mx-auto flex min-h-[80vh] max-w-xl items-center justify-center p-10 text-center">
        <p className="text-neutral-500">{pleaseWait}</p>
      </main>
    );
  }

  if (question) {
    return (
      <main className="mx-auto flex min-h-[80vh] w-full max-w-3xl flex-col items-center justify-center gap-6 p-6">
        <p className="text-sm uppercase tracking-widest text-neutral-500">Doctor is asking:</p>
        <BilingualPrompt primary={question.text} />
        <button
          type="button"
          onClick={ptt.toggle}
          disabled={ptt.status === 'starting' || ptt.status === 'stopping'}
          className={`h-44 w-44 rounded-full border-8 text-2xl font-bold shadow-xl focus:outline-none focus:ring-8 disabled:opacity-60 ${
            ptt.status === 'recording'
              ? 'bg-red-600 border-red-200 text-white animate-pulse'
              : 'bg-blue-600 border-blue-200 text-white hover:bg-blue-700'
          }`}
        >
          {ptt.status === 'recording' ? '⏹' : '🎤'}
        </button>
        <p className="text-xl text-neutral-700">
          {ptt.status === 'recording'
            ? listening
            : ptt.status === 'starting'
              ? 'One moment…'
              : pressAndSpeak}
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-[80vh] w-full max-w-xl flex-col items-center justify-center gap-6 p-10 text-center">
      <div className="h-24 w-24 animate-spin rounded-full border-8 border-blue-200 border-t-blue-600" />
      <h2 className="text-4xl font-bold">
        {eta !== null ? `Doctor will respond in ~${eta} minutes` : 'Waiting for the doctor…'}
      </h2>
      <p className="text-neutral-500">Please stay seated. We'll play any questions here.</p>
    </main>
  );
}
