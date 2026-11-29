'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { stopCurrent } from './audio';

type Options = {
  onAudio: (blob: Blob) => void;
  /**
   * Auto-stop after this many ms of silence following at least `warmupMs` of speech.
   * Disable by setting to 0 or omitting.
   */
  autoStopSilenceMs?: number;
  /** Minimum speech detected (ms) before silence detection arms. */
  warmupMs?: number;
  /** RMS threshold below which the mic is "silent". 0..1, typical speech > 0.03. */
  silenceRms?: number;
};
type Status = 'idle' | 'starting' | 'recording' | 'stopping';

/**
 * MediaRecorder-driven mic capture with:
 *  - click-to-toggle (reliable on kiosks; press-and-hold is fragile)
 *  - barge-in: stop any AI TTS clip currently playing before we open the mic
 *  - auto-stop on silence: configurable VAD via WebAudio RMS
 *
 * Never throws: on mic denial / unsupported browser, `error` is set.
 */
export function usePushToTalk({
  onAudio,
  autoStopSilenceMs = 1500,
  warmupMs = 400,
  silenceRms = 0.015,
}: Options) {
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const stopRequested = useRef(false);
  const statusRef = useRef<Status>('idle');
  const [status, _setStatus] = useState<Status>('idle');
  const setStatus = useCallback((next: Status) => {
    statusRef.current = next;
    _setStatus(next);
  }, []);
  const [error, setError] = useState<string | null>(null);

  // VAD plumbing
  const audioCtx = useRef<AudioContext | null>(null);
  const analyser = useRef<AnalyserNode | null>(null);
  const vadRaf = useRef<number | null>(null);
  const stoppedViaVad = useRef(false);

  function teardownVad() {
    if (vadRaf.current !== null) {
      cancelAnimationFrame(vadRaf.current);
      vadRaf.current = null;
    }
    analyser.current?.disconnect();
    analyser.current = null;
    audioCtx.current?.close().catch(() => undefined);
    audioCtx.current = null;
  }

  const stop = useCallback(() => {
    if (statusRef.current === 'starting') {
      stopRequested.current = true;
      return;
    }
    if (rec.current && rec.current.state !== 'inactive') {
      setStatus('stopping');
      try {
        rec.current.stop();
      } catch {
        /* onstop will still fire */
      }
    } else {
      setStatus('idle');
    }
  }, [setStatus]);

  const start = useCallback(async () => {
    if (statusRef.current !== 'idle') return;
    stopCurrent(); // barge-in: silence any AI TTS clip before we open the mic
    setError(null);
    setStatus('starting');
    stopRequested.current = false;
    stoppedViaVad.current = false;
    try {
      if (typeof window === 'undefined' || !window.MediaRecorder) {
        setError('MediaRecorder not supported in this browser');
        setStatus('idle');
        return;
      }
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { noiseSuppression: true, echoCancellation: true },
      });
      stream.current = s;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const mr = mimeType ? new MediaRecorder(s, { mimeType }) : new MediaRecorder(s);
      chunks.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size) chunks.current.push(e.data);
      };
      mr.onstop = () => {
        teardownVad();
        s.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: mr.mimeType || 'audio/webm' });
        if (blob.size > 0) onAudio(blob);
        rec.current = null;
        stream.current = null;
        setStatus('idle');
      };
      rec.current = mr;
      mr.start(250);

      // Spin up VAD if requested.
      if (autoStopSilenceMs > 0) {
        try {
          const AudioCtor = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
          if (AudioCtor) {
            const ctx = new AudioCtor();
            audioCtx.current = ctx;
            const src = ctx.createMediaStreamSource(s);
            const an = ctx.createAnalyser();
            an.fftSize = 1024;
            src.connect(an);
            analyser.current = an;
            const buf = new Uint8Array(an.frequencyBinCount);
            const startedAt = performance.now();
            let lastLoudAt = startedAt;
            let heardSpeech = false;
            const tick = () => {
              if (!analyser.current || !rec.current || rec.current.state === 'inactive') return;
              an.getByteTimeDomainData(buf);
              let sum = 0;
              for (let i = 0; i < buf.length; i++) {
                const v = (buf[i]! - 128) / 128;
                sum += v * v;
              }
              const rms = Math.sqrt(sum / buf.length);
              const now = performance.now();
              if (rms > silenceRms) {
                lastLoudAt = now;
                if (!heardSpeech && now - startedAt > warmupMs) heardSpeech = true;
              }
              if (heardSpeech && now - lastLoudAt > autoStopSilenceMs) {
                stoppedViaVad.current = true;
                stop();
                return;
              }
              vadRaf.current = requestAnimationFrame(tick);
            };
            vadRaf.current = requestAnimationFrame(tick);
          }
        } catch (e) {
          console.warn('[ptt] VAD setup failed:', (e as Error).message);
        }
      }

      if (stopRequested.current) {
        stopRequested.current = false;
        setStatus('stopping');
        try { mr.stop(); } catch { /* noop */ }
        return;
      }
      setStatus('recording');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Microphone unavailable');
      setStatus('idle');
    }
  }, [autoStopSilenceMs, onAudio, setStatus, silenceRms, stop, warmupMs]);

  const toggle = useCallback(() => {
    if (statusRef.current === 'idle') void start();
    else if (statusRef.current === 'recording') stop();
  }, [start, stop]);

  useEffect(() => {
    return () => {
      try { rec.current?.stop(); } catch { /* noop */ }
      stream.current?.getTracks().forEach((t) => t.stop());
      teardownVad();
    };
  }, []);

  return { status, start, stop, toggle, error } as const;
}
