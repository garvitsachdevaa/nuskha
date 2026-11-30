'use client';
// Tap-to-start / tap-to-stop recorder (replaces press-and-hold: elderly users tap).
// Auto-stops at maxMs, and after `autoStopSilenceMs` of silence once speech was heard (0 disables).
// Defaults are generous (8 s pause, 3 min): a patient pausing to think must not be cut off.
// Exposes a 0..1 input level for the VoiceOrb meter and elapsed ms.
// Never throws: `error` is set when the mic is denied or MediaRecorder is missing.
import { useCallback, useEffect, useRef, useState } from 'react';

export function useRecorder({
  onAudio,
  maxMs = 180_000,
  autoStopSilenceMs = 8000,
  warmupMs = 400,
  silenceRms = 0.015,
}: {
  onAudio: (blob: Blob) => void;
  maxMs?: number;
  autoStopSilenceMs?: number;
  /** Speech (ms) needed before silence detection arms. */
  warmupMs?: number;
  /** RMS below which the mic counts as silent (0..1; speech is typically > 0.03). */
  silenceRms?: number;
}) {
  const starting = useRef(false);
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
    // Guard against double taps while the mic permission prompt / device opens.
    if (starting.current || (rec.current && rec.current.state !== 'inactive')) return;
    starting.current = true;
    setError(null);
    if (typeof window === 'undefined' || !window.MediaRecorder || !navigator.mediaDevices) {
      setError('Microphone not supported in this browser');
      starting.current = false;
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true } });
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m));
      const mr = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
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
        const t0 = performance.now();
        let lastLoud = t0;
        let heardSpeech = false;
        const tick = () => {
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += ((v - 128) / 128) ** 2;
          const rms = Math.sqrt(sum / buf.length);
          setLevel(Math.min(1, rms * 4));
          const now = performance.now();
          if (rms > silenceRms) {
            lastLoud = now;
            if (now - t0 > warmupMs) heardSpeech = true;
          }
          // Auto-stop once the patient has spoken and then gone quiet.
          if (autoStopSilenceMs > 0 && heardSpeech && now - lastLoud > autoStopSilenceMs) {
            stop();
            return;
          }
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
      mr.start(250);
      rec.current = mr;
      starting.current = false;
      setRecording(true);
    } catch (e) {
      starting.current = false;
      cleanup();
      setError(e instanceof Error ? e.message : 'Microphone unavailable');
      setRecording(false);
    }
  }, [autoStopSilenceMs, cleanup, maxMs, silenceRms, stop, warmupMs]);

  useEffect(() => () => {
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop();
    cleanup();
  }, [cleanup]);

  return { recording, level, elapsed, maxMs, error, start, stop } as const;
}
