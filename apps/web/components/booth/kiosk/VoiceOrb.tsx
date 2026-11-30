'use client';
// The kiosk microphone: one big round button with four visible states (spec §6.2).
//  idle      → "Tap to speak"
//  listening → level ring + timer, "Tap when you finish" (auto-stops at 45 s)
//  thinking  → dots (request in flight)
//  speaking  → waveform + "AI voice" tag (R14)
// `long` is for answers that take time (the patient's whole story, a correction): the mic waits through
// longer pauses, allows up to 3 minutes (long audio is transcribed in pieces) and shows an "I'm done"
// button, so the patient is not cut off while thinking.
import { Check, Mic, Sparkles, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { useBoothI18n } from '../i18n-context';
import { useKiosk } from './KioskContext';
import { useRecorder } from './useRecorder';

/** Short answers (yes/no, a number): stop soon after the patient goes quiet. */
const SHORT = { maxMs: 45_000, autoStopSilenceMs: 1500 };
/** Long answers: a pause to think must not end the turn; "I'm done" ends it. */
export const LONG = { maxMs: 180_000, autoStopSilenceMs: 8000 };

function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function VoiceOrb({
  onAudio,
  busy = false,
  disabled = false,
  size = 'lg',
  long = false,
}: {
  onAudio: (blob: Blob) => void;
  busy?: boolean;
  disabled?: boolean;
  size?: 'md' | 'lg';
  /** A long answer (the whole story, a correction): longer pauses, 3 min, an "I'm done" button. */
  long?: boolean;
}) {
  const { t } = useBoothI18n();
  const { speaking, stopAudio } = useKiosk();
  const rec = useRecorder({ onAudio, ...(long ? LONG : SHORT) });
  const state: 'idle' | 'listening' | 'thinking' | 'speaking' = rec.recording ? 'listening' : busy ? 'thinking' : speaking ? 'speaking' : 'idle';
  // Long answers count up (a countdown rushes the patient); short ones count down.
  const dim = size === 'lg' ? 'size-40' : 'size-28';

  const label = {
    idle: t('booth.talk.tapToSpeak'),
    listening: t('booth.talk.tapToStop'),
    thinking: t('booth.talk.thinking'),
    speaking: t('booth.talk.speaking'),
  }[state];

  function tap() {
    if (rec.recording) return rec.stop();
    stopAudio();
    void rec.start();
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative">
        {state === 'listening' && (
          <span
            aria-hidden
            className="absolute inset-0 rounded-full bg-primary/20 transition-transform duration-100"
            style={{ transform: `scale(${1.08 + rec.level * 0.35})` }}
          />
        )}
        <button
          type="button"
          onClick={tap}
          disabled={disabled || state === 'thinking'}
          aria-pressed={state === 'listening'}
          aria-label={label}
          className={cn(
            'relative flex items-center justify-center rounded-full border-4 text-white transition-colors disabled:opacity-60',
            dim,
            state === 'listening' ? 'border-brand-200 bg-emergency' : 'border-brand-200 bg-primary hover:bg-primary-hover',
          )}
        >
          {state === 'thinking' ? (
            <span className="flex gap-2" aria-hidden>
              {[0, 1, 2].map((i) => (
                <span key={i} className="size-3 rounded-full bg-white motion-safe:animate-bounce" style={{ animationDelay: `${i * 150}ms` }} />
              ))}
            </span>
          ) : state === 'speaking' ? (
            <span className="flex h-10 items-center gap-1.5" aria-hidden>
              {[0.5, 1, 0.7, 0.9, 0.4].map((h, i) => (
                <span key={i} className="w-1.5 rounded-full bg-white motion-safe:animate-pulse" style={{ height: `${h * 100}%`, animationDelay: `${i * 120}ms` }} />
              ))}
            </span>
          ) : state === 'listening' ? (
            <Square className="size-12 fill-white" aria-hidden />
          ) : (
            <Mic className="size-16" strokeWidth={2} aria-hidden />
          )}
        </button>
      </div>
      <p className="text-h3 font-semibold" aria-live="polite">
        {label}
      </p>
      {state === 'listening' && (
        <p className="text-body tabular-nums text-secondary-foreground" aria-hidden>
          <bdi dir="ltr">{long ? clock(rec.elapsed) : clock(rec.maxMs - rec.elapsed)}</bdi>
        </p>
      )}
      {state === 'listening' && long && (
        <>
          <Button type="button" size="kiosk" variant="primary" onClick={rec.stop}>
            <Check aria-hidden />
            {t('booth.talk.done')}
          </Button>
          <p className="max-w-md text-center text-body text-secondary-foreground">{t('booth.talk.takeYourTime')}</p>
        </>
      )}
      {state === 'speaking' && (
        <span lang="en" className="inline-flex items-center gap-1 rounded-full border border-ai-border bg-ai-bg px-2.5 py-0.5 text-small text-ai">
          <Sparkles aria-hidden className="size-3.5" />
          {t('booth.talk.aiVoice')}
        </span>
      )}
      {rec.error && (
        <p lang="en" className="text-small text-emergency">
          Microphone: {rec.error}. Operator can type instead.
        </p>
      )}
    </div>
  );
}
