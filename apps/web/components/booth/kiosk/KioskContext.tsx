'use client';
// Kiosk-wide services for every booth screen (spec §6.2):
//  speak(text)  – speak a prompt in the patient's language (or tell the operator to read it aloud)
//  playUrl(url) – play server audio (AI replies, read-back lines) through the same player
//  replay()     – "Listen again"
//  useBack(fn)  – register the Back action for the current screen
//  operator note – one English line in the operator strip
//  voiceBusy    – true while a prompt is being fetched or spoken: the shell locks the patient's buttons
//  readLevels() – live loudness of the AI voice (for the sound-wave bar); false when not measurable
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { langMeta } from '@nuskha/i18n/lang-meta';
import { fetchJson } from '@/lib/fetchJson';
import { useBoothI18n } from '../i18n-context';

type Kiosk = {
  sessionId: string;
  lang: string;
  boothName: string;
  speaking: boolean;
  /** A prompt is being fetched or spoken: patient buttons stay locked until it has been said. */
  voiceBusy: boolean;
  /** Fill `out` with the AI voice's frequency levels (0..255). Returns false when no live signal is available. */
  readLevels: (out: Uint8Array<ArrayBuffer>) => boolean;
  canReplay: boolean;
  speak: (text: string, opts?: { lang?: string }) => Promise<void>;
  playUrl: (url: string | null | undefined) => Promise<void>;
  stopAudio: () => void;
  replay: () => void;
  back: (() => void) | null;
  registerBack: (fn: (() => void) | null) => void;
  operatorNote: string | null;
  setOperatorNote: (note: string | null) => void;
  voiceNote: string | null;
};

const Ctx = createContext<Kiosk | null>(null);

export function KioskProvider({ sessionId, lang, boothName, children }: { sessionId: string; lang: string; boothName: string; children: ReactNode }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const last = useRef<{ kind: 'text'; text: string } | { kind: 'url'; url: string } | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const watchdog = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const analyser = useRef<AnalyserNode | null>(null);
  const liveSource = useRef<HTMLAudioElement | null>(null); // the element currently routed through the analyser
  const [canReplay, setCanReplay] = useState(false);
  const [back, setBack] = useState<(() => void) | null>(null);
  const [operatorNote, setOperatorNote] = useState<string | null>(null);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const clearWatchdog = useCallback(() => {
    if (watchdog.current) clearTimeout(watchdog.current);
    watchdog.current = null;
  }, []);
  /** Never leave the patient's buttons locked: release after `ms` even if the audio stalls. */
  const armWatchdog = useCallback(
    (a: HTMLAudioElement, ms: number) => {
      clearWatchdog();
      watchdog.current = setTimeout(() => {
        if (audio.current === a) setSpeaking(false);
      }, ms);
    },
    [clearWatchdog],
  );

  const stopAudio = useCallback(() => {
    audio.current?.pause();
    audio.current = null;
    clearWatchdog();
    setSpeaking(false);
  }, [clearWatchdog]);

  /** Route same-origin audio through an analyser so the wave bar follows the real voice. Only when the
   *  AudioContext is already running: routing through a suspended context would silence the clip. */
  const attachAnalyser = useCallback(async (a: HTMLAudioElement, url: string) => {
    try {
      if (new URL(url, window.location.href).origin !== window.location.origin) return; // cross-origin media would play silent
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!audioCtx.current) {
        audioCtx.current = new AC();
        analyser.current = audioCtx.current.createAnalyser();
        analyser.current.fftSize = 128;
        analyser.current.smoothingTimeConstant = 0.75;
        analyser.current.connect(audioCtx.current.destination);
      }
      const ctx = audioCtx.current;
      if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 200))]);
      if (ctx.state !== 'running' || audio.current !== a) return;
      ctx.createMediaElementSource(a).connect(analyser.current!);
      liveSource.current = a;
    } catch {
      /* no analyser: the wave bar animates on its own */
    }
  }, []);

  const readLevels = useCallback((out: Uint8Array<ArrayBuffer>) => {
    const an = analyser.current;
    if (!an || !liveSource.current || liveSource.current !== audio.current) return false;
    an.getByteFrequencyData(out);
    return true;
  }, []);

  const play = useCallback(
    async (url: string) => {
      audio.current?.pause();
      const a = new Audio(url);
      audio.current = a;
      a.onended = a.onerror = () => {
        if (audio.current === a) {
          clearWatchdog();
          setSpeaking(false);
        }
      };
      // Until the length is known, cap the lock at 60 s; then at the clip length plus a little slack.
      a.onloadedmetadata = () => {
        if (audio.current === a && Number.isFinite(a.duration)) armWatchdog(a, a.duration * 1000 + 2500);
      };
      try {
        setSpeaking(true);
        armWatchdog(a, 60_000);
        await attachAnalyser(a, url);
        if (audio.current !== a) return; // superseded while connecting
        await a.play();
      } catch {
        if (audio.current === a) {
          clearWatchdog();
          setSpeaking(false); // autoplay blocked or bad file: the text is still on screen
        }
      }
    },
    [attachAnalyser, armWatchdog, clearWatchdog],
  );

  const playUrl = useCallback(
    async (url: string | null | undefined) => {
      if (!url) return;
      last.current = { kind: 'url', url };
      setCanReplay(true);
      await play(url);
    },
    [play],
  );

  const speak = useCallback(
    async (text: string, opts?: { lang?: string }) => {
      if (!text.trim()) return;
      const speakLang = opts?.lang ?? lang;
      const m = langMeta(speakLang);
      last.current = { kind: 'text', text };
      if (!m.tts) {
        setCanReplay(false);
        setVoiceNote(`No voice for ${m.englishName}: please read the prompt aloud.`);
        return;
      }
      // Lock the patient's buttons while the voice is fetched too (capped, so a slow server never traps them).
      setPreparing(true);
      const cap = setTimeout(() => setPreparing(false), 12_000);
      const r = await fetchJson<{ audioUrl: string }>('/api/booth/speak', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, lang: speakLang }),
      }).finally(() => {
        clearTimeout(cap);
        setPreparing(false);
      });
      if (last.current?.kind !== 'text' || last.current.text !== text) return; // superseded
      if (!r.ok) {
        setVoiceNote('keyNotSet' in r ? `Voice key not set (${r.keyNotSet.key}): please read prompts aloud.` : 'Voice unavailable: please read prompts aloud.');
        return;
      }
      setVoiceNote(null);
      setCanReplay(true);
      last.current = { kind: 'url', url: r.data.audioUrl };
      await play(r.data.audioUrl);
    },
    [lang, play],
  );

  const replay = useCallback(() => {
    const l = last.current;
    if (l?.kind === 'url') void play(l.url);
    else if (l?.kind === 'text') void speak(l.text);
  }, [play, speak]);

  const registerBack = useCallback((fn: (() => void) | null) => setBack(() => fn), []);

  useEffect(
    () => () => {
      audio.current?.pause();
      clearWatchdog();
      void audioCtx.current?.close().catch(() => {});
    },
    [clearWatchdog],
  );

  const voiceBusy = speaking || preparing;
  const value = useMemo<Kiosk>(
    () => ({ sessionId, lang, boothName, speaking, voiceBusy, readLevels, canReplay, speak, playUrl, stopAudio, replay, back, registerBack, operatorNote, setOperatorNote, voiceNote }),
    [sessionId, lang, boothName, speaking, voiceBusy, readLevels, canReplay, speak, playUrl, stopAudio, replay, back, registerBack, operatorNote, voiceNote],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useKiosk(): Kiosk {
  const k = useContext(Ctx);
  if (!k) throw new Error('useKiosk outside KioskProvider');
  return k;
}

/** Speak `text` once whenever it changes (after the patient-language strings have loaded). */
export function useSpeakOnce(text: string | null | undefined, enabled = true) {
  const { speak } = useKiosk();
  const { loading } = useBoothI18n();
  useEffect(() => {
    if (enabled && !loading && text) void speak(text);
  }, [text, enabled, loading, speak]);
}

/** Register this screen's Back action (null/undefined hides the Back button). */
export function useBack(handler: (() => void) | null | undefined) {
  const { registerBack } = useKiosk();
  const ref = useRef(handler);
  useLayoutEffect(() => {
    ref.current = handler;
  });
  const has = !!handler;
  useEffect(() => {
    registerBack(has ? () => ref.current?.() : null);
    return () => registerBack(null);
  }, [has, registerBack]);
}
