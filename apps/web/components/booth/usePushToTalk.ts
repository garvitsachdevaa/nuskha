'use client';
import { useCallback, useRef, useState } from 'react';

type Options = { onAudio: (blob: Blob) => void };
type Status = 'idle' | 'recording' | 'stopping';

/**
 * MediaRecorder-based push-to-talk. `start()` begins capture; `stop()` ends it and
 * delivers the blob via `onAudio`. Never throws: `error` is set if the browser
 * denies the mic or doesn't support MediaRecorder (the fallback is tap mode).
 */
export function usePushToTalk({ onAudio }: Options) {
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);

  const start = useCallback(async () => {
    setError(null);
    try {
      if (typeof window === 'undefined' || !window.MediaRecorder) {
        setError('MediaRecorder not supported in this browser');
        return;
      }
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { noiseSuppression: true, echoCancellation: true },
      });
      stream.current = s;
      const mr = new MediaRecorder(s, { mimeType: 'audio/webm' });
      chunks.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size) chunks.current.push(e.data);
      };
      mr.onstop = () => {
        s.getTracks().forEach((t) => t.stop());
        onAudio(new Blob(chunks.current, { type: 'audio/webm' }));
        setStatus('idle');
      };
      mr.start();
      rec.current = mr;
      setStatus('recording');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Microphone unavailable');
      setStatus('idle');
    }
  }, [onAudio]);

  const stop = useCallback(() => {
    if (rec.current && rec.current.state !== 'inactive') {
      setStatus('stopping');
      rec.current.stop();
    } else {
      setStatus('idle');
    }
  }, []);

  return { status, start, stop, error } as const;
}
