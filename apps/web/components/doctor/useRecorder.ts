'use client';
import { useCallback, useRef, useState } from 'react';

/** Minimal MediaRecorder wrapper: start() then stop() → audio Blob (webm/opus in most browsers). */
export function useRecorder() {
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const supported = typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined' && !!navigator.mediaDevices;

  const start = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size > 0 && chunks.current.push(e.data);
      r.start();
      rec.current = r;
      setRecording(true);
    } catch {
      setError('Microphone not available. Allow microphone access or type instead.');
    }
  }, []);

  const stop = useCallback(
    () =>
      new Promise<Blob | null>((resolve) => {
        const r = rec.current;
        if (!r) return resolve(null);
        r.onstop = () => {
          r.stream.getTracks().forEach((t) => t.stop());
          rec.current = null;
          setRecording(false);
          resolve(chunks.current.length ? new Blob(chunks.current, { type: r.mimeType || 'audio/webm' }) : null);
        };
        r.stop();
      }),
    [],
  );

  return { supported, recording, error, start, stop };
}
