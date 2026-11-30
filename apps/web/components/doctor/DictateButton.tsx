'use client';
import { useEffect, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useRecorder } from './useRecorder';

/** Record once (mixed Hindi/English is fine), stop → hands the audio to the parent. */
export function DictateButton({ onAudio, disabled }: { onAudio: (audio: Blob) => void; disabled?: boolean }) {
  const rec = useRecorder();
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!startedAt) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [startedAt]);

  if (!rec.supported) return <p className="text-small text-muted-foreground">Recording is not supported in this browser. Type the dictation instead.</p>;

  const toggle = async () => {
    if (!rec.recording) {
      await rec.start();
      setStartedAt(Date.now());
      setNow(Date.now());
      return;
    }
    const blob = await rec.stop();
    setStartedAt(null);
    if (blob) onAudio(blob);
  };

  const secs = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  return (
    <div className="flex flex-col items-start gap-1">
      <Button size="lg" variant={rec.recording ? 'danger' : 'primary'} onClick={() => void toggle()} disabled={disabled} aria-pressed={rec.recording}>
        {rec.recording ? (
          <>
            <Square aria-hidden className="fill-current" /> Stop dictation{' '}
            <bdi dir="ltr" className="tabular-nums">
              {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}
            </bdi>
          </>
        ) : (
          <>
            <Mic aria-hidden /> Dictate prescription
          </>
        )}
      </Button>
      {rec.error && <p className="text-small text-emergency">{rec.error}</p>}
    </div>
  );
}
