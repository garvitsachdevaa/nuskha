'use client';
// Kiosk-wide services for every booth screen (spec §6.2):
//  speak(text)  – speak a prompt in the patient's language (or tell the operator to read it aloud)
//  playUrl(url) – play server audio (AI replies, read-back lines) through the same player
//  replay()     – "Listen again"
//  useBack(fn)  – register the Back action for the current screen
//  operator note – one English line in the operator strip
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { langMeta } from '@nuskha/i18n/lang-meta';
import { fetchJson } from '@/lib/fetchJson';
import { useBoothI18n } from '../i18n-context';

type Kiosk = {
  sessionId: string;
  lang: string;
  boothName: string;
  speaking: boolean;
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
  const [canReplay, setCanReplay] = useState(false);
  const [back, setBack] = useState<(() => void) | null>(null);
  const [operatorNote, setOperatorNote] = useState<string | null>(null);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const stopAudio = useCallback(() => {
    audio.current?.pause();
    audio.current = null;
    setSpeaking(false);
  }, []);

  const play = useCallback(async (url: string) => {
    audio.current?.pause();
    const a = new Audio(url);
    audio.current = a;
    a.onended = a.onerror = () => {
      if (audio.current === a) setSpeaking(false);
    };
    try {
      setSpeaking(true);
      await a.play();
    } catch {
      setSpeaking(false); // autoplay blocked or bad file: the text is still on screen
    }
  }, []);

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
      const r = await fetchJson<{ audioUrl: string }>('/api/booth/speak', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, lang: speakLang }),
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

  useEffect(() => () => audio.current?.pause(), []);

  const value = useMemo<Kiosk>(
    () => ({ sessionId, lang, boothName, speaking, canReplay, speak, playUrl, stopAudio, replay, back, registerBack, operatorNote, setOperatorNote, voiceNote }),
    [sessionId, lang, boothName, speaking, canReplay, speak, playUrl, stopAudio, replay, back, registerBack, operatorNote, voiceNote],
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
