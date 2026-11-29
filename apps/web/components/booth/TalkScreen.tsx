'use client';
// Symptom conversation. The first question is shown and spoken; every turn is labelled (patient vs AI,
// R14); the mic is a tap-to-talk VoiceOrb; read-backs (R6) use the ReadBackCard. Without a speech key
// the operator types what the patient says.
import { useEffect, useRef, useState } from 'react';
import { Send, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';
import { postTap, postUtteranceAudio } from './api';
import { useBoothI18n } from './i18n-context';
import { useKiosk } from './kiosk/KioskContext';
import { OperatorError, ReadBackCard } from './kiosk/parts';
import { VoiceOrb } from './kiosk/VoiceOrb';

type Bubble = { who: 'ai' | 'patient'; text: string };

export function TalkScreen({
  sessionId,
  voiceAvailable,
  onStateChange,
}: {
  sessionId: string;
  voiceAvailable: boolean;
  onStateChange: (next: string, emergency: boolean, teleManas: boolean) => void;
}) {
  const { t, loading } = useBoothI18n();
  const { speak, playUrl } = useKiosk();
  const first = t('booth.talk.chiefPrompt');
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [busy, setBusy] = useState(false);
  const [readBack, setReadBack] = useState<{ text: string; field: string } | null>(null);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const chatRef = useRef<HTMLDivElement | null>(null);
  const greeted = useRef(false);

  useEffect(() => {
    if (loading || greeted.current) return;
    greeted.current = true;
    void speak(first);
  }, [loading, first, speak]);

  useEffect(() => {
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: 'smooth' });
  }, [bubbles.length, readBack]);

  async function handle(r: Awaited<ReturnType<typeof postUtteranceAudio>>) {
    setBusy(false);
    if (!r.ok) return setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key} (${r.keyNotSet.feature})` : r.error);
    setError(null);
    const d = r.data;
    setBubbles((b) => [...b, ...(d.transcript ? [{ who: 'patient' as const, text: d.transcript }] : []), ...(d.replyText ? [{ who: 'ai' as const, text: d.replyText }] : [])]);
    setReadBack(d.readBack && d.readBack.field !== 'tele_manas' ? d.readBack : null);
    if (d.replyAudioUrl) await playUrl(d.replyAudioUrl);
    onStateChange(d.state, Boolean(d.emergency), d.readBack?.field === 'tele_manas');
  }

  async function sendAudio(blob: Blob) {
    setBusy(true);
    await handle(await postUtteranceAudio(sessionId, blob));
  }
  async function sendTap(answer: string) {
    setBusy(true);
    await handle(await postTap(sessionId, answer));
  }

  const all: Bubble[] = [{ who: 'ai', text: first }, ...bubbles];

  return (
    <div className="flex h-full w-full max-w-4xl flex-col gap-5">
      <div ref={chatRef} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pe-1" aria-live="polite">
        {all.map((b, i) => (
          <div key={i} className={cn('flex max-w-[85%] flex-col gap-1', b.who === 'patient' ? 'self-end items-end' : 'self-start')}>
            <span className={cn('inline-flex items-center gap-1 text-small font-medium', b.who === 'ai' ? 'text-ai' : 'text-secondary-foreground')}>
              {b.who === 'ai' && <Sparkles aria-hidden className="size-3.5" />}
              {b.who === 'ai' ? t('booth.talk.assistant') : t('booth.talk.you')}
            </span>
            <p
              className={cn(
                'rounded-xl px-5 py-3 text-h3',
                b.who === 'ai' ? 'rounded-ss-sm border border-border bg-card' : 'rounded-se-sm bg-primary-subtle',
                i === all.length - 1 && b.who === 'ai' && !readBack && 'text-h2 font-semibold',
              )}
            >
              {b.text}
            </p>
          </div>
        ))}
      </div>

      {error && <OperatorError>{error}</OperatorError>}

      {readBack ? (
        <ReadBackCard heard={readBack.text} onYes={() => void sendTap('YES')} onChange={() => void sendTap('NO')} busy={busy} />
      ) : voiceAvailable ? (
        <div className="flex justify-center pb-2">
          <VoiceOrb onAudio={(b) => void sendAudio(b)} busy={busy} />
        </div>
      ) : (
        <form
          lang="en"
          dir="ltr"
          className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const text = typed.trim();
            if (!text) return;
            setTyped('');
            void sendTap(text);
          }}
        >
          <label htmlFor="op-typed" className="text-small font-medium text-secondary-foreground">
            Voice is not available. Operator: type what the patient says.
          </label>
          <div className="flex gap-2">
            <Input id="op-typed" value={typed} onChange={(e) => setTyped(e.target.value)} className="h-14 text-h3" />
            <Button type="submit" size="lg" loading={busy} disabled={!typed.trim()}>
              <Send aria-hidden />
              Send
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
