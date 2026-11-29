'use client';
// Tap-to-start / tap-to-stop recorder (replaces press-and-hold: elderly users tap).
// Auto-stops at maxMs. Exposes a 0..1 input level for the VoiceOrb meter and elapsed ms.
// Never throws: `error` is set when the mic is denied or MediaRecorder is missing.
import { useCallback, useEffect, useRef, useState } from 'react';

export function useRecorder({ onAudio, maxMs = 45_000 }: { onAudio: (blob: Blob) => void; maxMs?: number }) {
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const raf = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const onAudioRef = useRef(onAudio);
  const [recording, setRecording] = useState(false);
  const [level, setLevel] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onAudioRef.current = onAudio;
  }, [onAudio]);

  const cleanup = useCallback(() => {
    if (raf.current) cancelAnimationFrame(raf.current);
    if (timer.current) clearInterval(timer.current);
    raf.current = null;
    timer.current = null;
    void ctx.current?.close().catch(() => {});
    ctx.current = null;
    setLevel(0);
  }, []);

  const stop = useCallback(() => {
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop();
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (typeof window === 'undefined' || !window.MediaRecorder || !navigator.mediaDevices) {
      setError('Microphone not supported in this browser');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true } });
      const mr = new MediaRecorder(stream, MediaRecorder.isTypeSupported('audio/webm') ? { mimeType: 'audio/webm' } : undefined);
      chunks.current = [];
      mr.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        cleanup();
        setRecording(false);
        const blob = new Blob(chunks.current, { type: mr.mimeType || 'audio/webm' });
        if (blob.size > 0) onAudioRef.current(blob);
      };
      // Level meter
      try {
        const ac = new AudioContext();
        ctx.current = ac;
        const analyser = ac.createAnalyser();
        analyser.fftSize = 512;
        ac.createMediaStreamSource(stream).connect(analyser);
        const buf = new Uint8Array(analyser.fftSize);
        const tick = () => {
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += ((v - 128) / 128) ** 2;
          setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4));
          raf.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        // meter is cosmetic
      }
      const started = Date.now();
      setElapsed(0);
      timer.current = setInterval(() => {
        const ms = Date.now() - started;
        setElapsed(ms);
        if (ms >= maxMs) stop();
      }, 250);
      mr.start();
      rec.current = mr;
      setRecording(true);
    } catch (e) {
      cleanup();
      setError(e instanceof Error ? e.message : 'Microphone unavailable');
      setRecording(false);
    }
  }, [cleanup, maxMs, stop]);

  useEffect(() => () => {
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop();
    cleanup();
  }, [cleanup]);

  return { recording, level, elapsed, maxMs, error, start, stop } as const;
}
