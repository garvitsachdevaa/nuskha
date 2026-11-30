'use client';
// The main action for low-literacy patients: a full-width primary "Listen" button on every screen.
// Uses the server voice; if no speech key is set, falls back to the phone's own voice, and never shows
// a developer "key not set" message to a patient.
import { useRef, useState } from 'react';
import { Square, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { fetchJson } from '@/lib/fetchJson';

export function ReadAloud({ text, lang, label, busyLabel }: { text: string; lang: string; label: string; busyLabel: string }) {
  const [busy, setBusy] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  function stop() {
    audio.current?.pause();
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
    setBusy(false);
  }

  function browserVoice() {
    if (typeof window === 'undefined' || !window.speechSynthesis) return setBusy(false);
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.onend = u.onerror = () => setBusy(false);
    window.speechSynthesis.speak(u);
  }

  async function speak() {
    if (busy) return stop();
    setBusy(true);
    const r = await fetchJson<{ audioUrl: string }>(`/api/patient/tts?${new URLSearchParams({ text, lang })}`);
    if (!r.ok) return browserVoice();
    const a = new Audio(r.data.audioUrl);
    audio.current = a;
    a.onended = () => setBusy(false);
    a.onerror = () => browserVoice();
    a.play().catch(() => browserVoice());
  }

  return (
    <Button size="lg" className="w-full" onClick={() => void speak()} aria-pressed={busy}>
      {busy ? <Square aria-hidden className="fill-current" /> : <Volume2 aria-hidden />}
      {busy ? busyLabel : label}
    </Button>
  );
}
