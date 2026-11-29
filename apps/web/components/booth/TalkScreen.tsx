'use client';
import { useEffect, useRef, useState } from 'react';
import type { UtteranceResponse } from '@nuskha/contracts';
import { KeyNotSet } from '@/components/KeyNotSet';
import { postTap, postUtteranceAudio } from './api';
import { playAudio } from './audio';
import { usePushToTalk } from './usePushToTalk';
import { BigButton, BilingualPrompt } from './ui';
import { useBoothText } from './i18n-context';

type Bubble = { who: 'patient' | 'ai'; text: string };

export function TalkScreen({
  sessionId,
  voiceAvailable,
  initialPrompt,
  onStateChange,
}: {
  sessionId: string;
  voiceAvailable: boolean;
  initialPrompt?: string;
  onStateChange: (next: string, emergency: boolean, teleManas: boolean) => void;
}) {
  const [bubbles, setBubbles] = useState<Bubble[]>(
    initialPrompt ? [{ who: 'ai', text: initialPrompt }] : [],
  );
  const [busy, setBusy] = useState(false);
  const [readBack, setReadBack] = useState<{ text: string; field: string } | null>(null);
  const [typed, setTyped] = useState('');
  const [keyBanner, setKeyBanner] = useState<{ key: string; feature: string } | null>(null);
  const chatRef = useRef<HTMLDivElement | null>(null);

  const pleaseWait = useBoothText('booth.pleaseWait');
  const tapYes = useBoothText('booth.tapYes');
  const tapNo = useBoothText('booth.tapNo');
  const listening = useBoothText('booth.listening');
  const pressAndSpeak = useBoothText('booth.pressAndSpeak');
  const voiceUnavailable = useBoothText('booth.operator.voiceUnavailable');
  const typeHere = useBoothText('booth.operator.typeHere');
  const send = useBoothText('booth.operator.send');

  const ptt = usePushToTalk({
    onAudio: async (blob) => {
      await sendAudio(blob);
    },
  });

  useEffect(() => {
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: 'smooth' });
  }, [bubbles.length]);

  function pushBubble(b: Bubble) {
    setBubbles((prev) => [...prev, b]);
  }

  async function handleResponse(r: Awaited<ReturnType<typeof postUtteranceAudio>>) {
    setBusy(false);
    if (!r.ok) {
      if ('keyNotSet' in r) setKeyBanner(r.keyNotSet);
      return;
    }
    const data = r.data;
    if (data.transcript) pushBubble({ who: 'patient', text: data.transcript });
    if (data.replyText) pushBubble({ who: 'ai', text: data.replyText });
    if (data.replyAudioUrl) await playAudio(data.replyAudioUrl);
    setReadBack(data.readBack ?? null);
    onStateChange(data.state, Boolean(data.emergency), data.readBack?.field === 'tele_manas');
  }

  async function sendAudio(blob: Blob) {
    setBusy(true);
    const r = await postUtteranceAudio(sessionId, blob);
    await handleResponse(r as Awaited<ReturnType<typeof postUtteranceAudio>>);
  }

  async function sendTap(answer: 'YES' | 'NO' | string) {
    setBusy(true);
    const r = await postTap(sessionId, answer);
    await handleResponse(r as Awaited<ReturnType<typeof postUtteranceAudio>>);
  }

  async function sendTyped() {
    const text = typed.trim();
    if (!text) return;
    setTyped('');
    await sendTap(text);
  }

  return (
    <main className="mx-auto flex min-h-[80vh] w-full max-w-3xl flex-col gap-6 p-6">
      {keyBanner ? <KeyNotSet keyName={keyBanner.key} feature={keyBanner.feature} /> : null}

      <div
        ref={chatRef}
        className="min-h-[40vh] max-h-[55vh] overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-4 space-y-3"
      >
        {bubbles.map((b, i) => (
          <div
            key={i}
            className={`max-w-[85%] rounded-2xl px-5 py-4 text-2xl leading-snug ${
              b.who === 'ai'
                ? 'bg-blue-50 text-blue-950'
                : 'bg-emerald-50 text-emerald-950 ml-auto'
            }`}
          >
            {b.text}
          </div>
        ))}
        {busy ? <p className="text-center text-neutral-500">{pleaseWait}</p> : null}
      </div>

      {readBack ? (
        <div className="space-y-4">
          <BilingualPrompt primary={readBack.text} />
          <div className="grid grid-cols-2 gap-6">
            <BigButton onClick={() => sendTap('YES')} variant="yes" disabled={busy}>
              ✅ {tapYes}
            </BigButton>
            <BigButton onClick={() => sendTap('NO')} variant="no" disabled={busy}>
              ✏️ {tapNo}
            </BigButton>
          </div>
        </div>
      ) : voiceAvailable ? (
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onMouseDown={ptt.start}
            onMouseUp={ptt.stop}
            onTouchStart={(e) => { e.preventDefault(); ptt.start(); }}
            onTouchEnd={(e) => { e.preventDefault(); ptt.stop(); }}
            disabled={busy}
            className={`h-44 w-44 rounded-full border-8 text-2xl font-bold shadow-xl focus:outline-none focus:ring-8 ${
              ptt.status === 'recording'
                ? 'bg-red-600 border-red-200 text-white animate-pulse'
                : 'bg-blue-600 border-blue-200 text-white hover:bg-blue-700'
            }`}
          >
            🎤
          </button>
          <p className="text-xl text-neutral-700">
            {ptt.status === 'recording' ? listening : pressAndSpeak}
          </p>
          {ptt.error ? <p className="text-red-600">{ptt.error}</p> : null}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-neutral-500">{voiceUnavailable}</p>
          <div className="flex gap-3">
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') sendTyped(); }}
              placeholder={typeHere}
              className="flex-1 rounded-2xl border border-neutral-300 px-5 py-4 text-xl"
            />
            <BigButton onClick={sendTyped} disabled={busy || !typed.trim()}>
              {send}
            </BigButton>
          </div>
        </div>
      )}
    </main>
  );
}
