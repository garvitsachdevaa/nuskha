'use client';
import { useEffect, useState } from 'react';
import {
  confirmAll,
  fetchConfirmation,
  postConfirmationVoice,
  type ConfirmationLine,
} from './api';
import { playAudio } from './audio';
import { usePushToTalk } from './usePushToTalk';
import { useBoothText } from './i18n-context';
import { BigButton, BilingualPrompt } from './ui';

export function ConfirmationScreen({
  sessionId,
  onConfirmed,
}: {
  sessionId: string;
  onConfirmed: () => void;
}) {
  const [lines, setLines] = useState<ConfirmationLine[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [busy, setBusy] = useState(true); // loading lines on mount
  const [error, setError] = useState<string | null>(null);

  const tapYes = useBoothText('booth.tapYes');
  const tapNo = useBoothText('booth.tapNo');
  const pleaseWait = useBoothText('booth.pleaseWait');
  const listening = useBoothText('booth.listening');
  const pressAndSpeak = useBoothText('booth.pressAndSpeak');

  const current = lines?.[idx];

  useEffect(() => {
    let cancelled = false;
    void fetchConfirmation(sessionId).then(async (r) => {
      if (cancelled) return;
      setBusy(false);
      if (!r.ok) {
        setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
        return;
      }
      setLines(r.data.lines);
      setIdx(0);
      // Autoplay the first line.
      if (r.data.lines[0]?.audioUrl) await playAudio(r.data.lines[0].audioUrl);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  async function nextLine() {
    if (!lines) return;
    const i = idx + 1;
    if (i >= lines.length) {
      // All lines accepted → confirm the whole thing.
      setBusy(true);
      const r = await confirmAll(sessionId);
      setBusy(false);
      if (!r.ok) {
        setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
        return;
      }
      onConfirmed();
      return;
    }
    setIdx(i);
    if (lines[i]?.audioUrl) await playAudio(lines[i]!.audioUrl!);
  }

  const ptt = usePushToTalk({
    onAudio: async (blob) => {
      if (!current || !lines) return;
      setBusy(true);
      const r = await postConfirmationVoice(sessionId, {
        audio: blob,
        lineId: current.id,
        field: current.field,
        lineEn: current.textEn,
        valueBefore: current.textEn, // the agent sees the whole line; accepts/rejects via rationale
      });
      setBusy(false);
      if (!r.ok) {
        setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
        return;
      }
      if (r.data.accepted && r.data.newLineEn && r.data.newLinePatient) {
        // Replace the current line in place; re-read; let the operator accept.
        const copy = [...lines];
        copy[idx] = {
          ...current,
          textEn: r.data.newLineEn,
          textPatient: r.data.newLinePatient,
          audioUrl: r.data.audioUrl ?? null,
        };
        setLines(copy);
        if (r.data.audioUrl) await playAudio(r.data.audioUrl);
      } else {
        // Patient just denied; keep showing the current line so they can try again.
        setError(r.data.rationale ?? 'Could not understand the correction');
      }
    },
  });

  if (!lines) {
    return (
      <main className="mx-auto flex min-h-[80vh] max-w-xl items-center justify-center p-10 text-center">
        <p className="text-neutral-500">{pleaseWait}</p>
      </main>
    );
  }

  if (!current) {
    return (
      <main className="mx-auto flex min-h-[80vh] max-w-xl items-center justify-center p-10 text-center">
        <p className="text-neutral-500">Nothing to confirm yet.</p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-[80vh] w-full max-w-3xl flex-col gap-6 p-6">
      <p className="text-center text-sm text-neutral-500">
        Line {idx + 1} / {lines.length}
      </p>
      <BilingualPrompt primary={current.textPatient} english={current.textEn} className="max-w-2xl" />

      {error ? <p className="text-center text-red-600">{error}</p> : null}

      <div className="grid grid-cols-2 gap-6">
        <BigButton onClick={nextLine} variant="yes" disabled={busy}>
          ✅ {tapYes}
        </BigButton>
        <button
          type="button"
          onMouseDown={ptt.start}
          onMouseUp={ptt.stop}
          onTouchStart={(e) => { e.preventDefault(); ptt.start(); }}
          onTouchEnd={(e) => { e.preventDefault(); ptt.stop(); }}
          disabled={busy}
          className={`rounded-2xl px-8 py-6 text-3xl font-bold shadow-md focus:outline-none focus:ring-4 ${
            ptt.status === 'recording'
              ? 'bg-red-600 text-white animate-pulse ring-red-300'
              : 'bg-amber-500 text-white hover:bg-amber-600 ring-amber-300'
          }`}
        >
          ✏️ {ptt.status === 'recording' ? listening : tapNo}
        </button>
      </div>
      {ptt.status === 'idle' ? null : (
        <p className="text-center text-sm text-neutral-500">{pressAndSpeak}</p>
      )}
      {ptt.error ? <p className="text-center text-red-600">{ptt.error}</p> : null}
    </main>
  );
}
