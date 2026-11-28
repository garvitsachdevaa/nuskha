'use client';
import { useRef, useState } from 'react';
import { fetchJson } from '@/lib/fetchJson';
import { KeyNotSet } from '@/components/KeyNotSet';

/** 🔊 button on every patient screen. Speaks `text` in `lang`; shows <KeyNotSet /> if no speech key. */
export function ReadAloud({ text, lang, label, busyLabel }: { text: string; lang: string; label: string; busyLabel: string }) {
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState<{ key: string; feature: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  async function speak() {
    audio.current?.pause();
    setBusy(true);
    setFailed(false);
    const r = await fetchJson<{ audioUrl: string }>(
      `/api/patient/tts?${new URLSearchParams({ text, lang })}`,
    );
    if (!r.ok) {
      setBusy(false);
      if ('keyNotSet' in r) setMissing(r.keyNotSet);
      else setFailed(true);
      return;
    }
    const a = new Audio(r.data.audioUrl);
    audio.current = a;
    a.onended = () => setBusy(false);
    a.onerror = () => {
      setBusy(false);
      setFailed(true);
    };
    a.play().catch(() => {
      setBusy(false);
      setFailed(true);
    });
  }

  if (missing) return <KeyNotSet keyName={missing.key} feature={missing.feature} />;
  return (
    <button
      type="button"
      onClick={speak}
      disabled={busy}
      aria-label={label}
      className={`flex items-center gap-2 self-start rounded-full border-2 border-neutral-900 px-4 py-2 text-lg font-semibold disabled:opacity-60 ${
        failed ? 'border-red-600 text-red-700' : ''
      }`}
    >
      <span aria-hidden>🔊</span> {busy ? busyLabel : label}
    </button>
  );
}
