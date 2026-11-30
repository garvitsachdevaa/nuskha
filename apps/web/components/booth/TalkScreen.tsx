'use client';
// Symptom conversation. The first question is shown and spoken; every turn is labelled (patient vs AI,
// R14); the mic is a tap-to-talk VoiceOrb; read-backs (R6) use the ReadBackCard. Without a speech key
// the operator types what the patient says.
// Structured intake: the first question asks for the whole story in one go (server-made, in any of
// the 22 languages, kept in the transcript); the read-back is the patient's points as a list.
import { useEffect, useRef, useState } from 'react';
import { Send, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';
import { fetchIntakePoints, postOpening, postTap, postUtteranceAudio, type IntakePoints } from './api';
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
  const fallbackFirst = t('booth.talk.chiefPrompt');
  const [opening, setOpening] = useState<string | null>(null);
  const first = opening ?? fallbackFirst;
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [points, setPoints] = useState<IntakePoints | null>(null);
  const [busy, setBusy] = useState(false);
  const [readBack, setReadBack] = useState<{ text: string; field: string } | null>(null);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  // The patient pressed "Change" on their points: the next answer is a correction, which can be long.
  const [correcting, setCorrecting] = useState(false);
  const chatRef = useRef<HTMLDivElement | null>(null);
  const greeted = useRef(false);

  useEffect(() => {
    if (loading || greeted.current) return;
    greeted.current = true;
    void (async () => {
      // The one detailed opening question; the short built-in prompt is only a fallback.
      const r = await postOpening(sessionId);
      if (r.ok && r.data.text) {
        setOpening(r.data.text);
        if (r.data.audioUrl) await playUrl(r.data.audioUrl);
        else await speak(r.data.text);
      } else {
        await speak(fallbackFirst);
      }
    })();
  }, [loading, fallbackFirst, speak, playUrl, sessionId]);

  useEffect(() => {
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: 'smooth' });
  }, [bubbles.length, readBack]);

  async function handle(r: Awaited<ReturnType<typeof postUtteranceAudio>>) {
    setBusy(false);
    if (!r.ok) return setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key} (${r.keyNotSet.feature})` : r.error);
    setError(null);
    const d = r.data;
    // The patient's points: shown as a list in the read-back card instead of one long AI bubble.
    const p = d.readBack?.field === 'summary' ? await fetchIntakePoints(sessionId) : null;
    setPoints(p?.ok ? p.data : null);
    const aiText = d.replyText && !p?.ok ? [{ who: 'ai' as const, text: d.replyText }] : [];
    setBubbles((b) => [...b, ...(d.transcript ? [{ who: 'patient' as const, text: d.transcript }] : []), ...aiText]);
    setReadBack(d.readBack && d.readBack.field !== 'tele_manas' ? d.readBack : null);
    if (d.replyAudioUrl) await playUrl(d.replyAudioUrl);
    onStateChange(d.state, Boolean(d.emergency), d.readBack?.field === 'tele_manas');
  }

  async function sendAudio(blob: Blob) {
    setBusy(true);
    await handle(await postUtteranceAudio(sessionId, blob));
  }
  async function sendTap(answer: string) {
    setCorrecting(readBack?.field === 'summary' && answer === 'NO');
    setBusy(true);
    await handle(await postTap(sessionId, answer));
  }

  const all: Bubble[] = [{ who: 'ai', text: first }, ...bubbles];
  // The whole story (first answer) and corrections get the patient mic: longer pauses + "I'm done".
  const longAnswer = !bubbles.some((b) => b.who === 'patient') || correcting;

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

      {readBack?.field === 'summary' && points ? (
        <ReadBackCard
          heard={
            <span className="mx-auto flex max-w-3xl flex-col gap-3 text-start">
              {points.points.map((pt, i) => (
                <span key={i} className="flex gap-3">
                  <span aria-hidden className="text-primary">•</span>
                  <span className="flex flex-col">
                    <span className="text-h3 font-semibold">{pt.patient}</span>
                    {pt.patient !== pt.en && (
                      <span lang="en" dir="ltr" className="text-body font-normal text-muted-foreground">
                        {pt.en}
                      </span>
                    )}
                  </span>
                </span>
              ))}
            </span>
          }
          onYes={() => void sendTap('YES')}
          onChange={() => void sendTap('NO')}
          busy={busy}
        />
      ) : readBack ? (
        <ReadBackCard heard={readBack.text} onYes={() => void sendTap('YES')} onChange={() => void sendTap('NO')} busy={busy} />
      ) : voiceAvailable ? (
        <div className="flex justify-center pb-2">
          <VoiceOrb onAudio={(b) => void sendAudio(b)} busy={busy} long={longAnswer} />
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
