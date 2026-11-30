import type { SpeechToText, TextToSpeech, Translator } from './types';
import type { LangCode } from '@nuskha/contracts';
import { toWav16k } from './audio';
import { requireKey } from '../keys';

const BASE = 'https://api.sarvam.ai';
const key = () => requireKey('SARVAM_API_KEY', 'Sarvam speech and translation');

function envSpeaker(): string | undefined {
  const v = process.env.SARVAM_TTS_SPEAKER?.trim();
  if (!v) return undefined;
  if (/^(your[-_]|<|placeholder|xxx)/i.test(v)) return undefined;
  return v;
}

export const sarvamStt: SpeechToText = {
  async stt(audio, { language, mimeType }) {
    const wav = mimeType.includes('wav') ? audio : await toWav16k(audio);
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'audio.wav');
    form.append('model', process.env.SARVAM_STT_MODEL ?? 'saarika:v2.5');
    form.append('language_code', language ?? 'unknown');
    const r = await fetch(`${BASE}/speech-to-text`, {
      method: 'POST',
      headers: { 'api-subscription-key': key() },
      body: form,
    });
    if (!r.ok) throw new Error(`Sarvam STT ${r.status}: ${await r.text()}`);
    const j = (await r.json()) as { transcript: string; language_code?: string };
    // Sarvam may not return a confidence score; use a neutral value and rely on read-back (R6).
    return {
      text: j.transcript,
      language: (j.language_code ?? language ?? 'hi-IN') as LangCode,
      confidence: 0.8,
    };
  },
};

export const sarvamTts: TextToSpeech = {
  async tts(text, { language, voice }) {
    const r = await fetch(`${BASE}/text-to-speech`, {
      method: 'POST',
      headers: {
        'api-subscription-key': key(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text,
        target_language_code: language,
        // Fall through to Sarvam's default voice if the env var is unset or still
        // holds the `.env.example` placeholder — Sarvam 400s on an unknown speaker name.
        speaker: voice ?? envSpeaker(),
        model: process.env.SARVAM_TTS_MODEL,
      }),
    });
    if (!r.ok) throw new Error(`Sarvam TTS ${r.status}: ${await r.text()}`);
    const j = (await r.json()) as { audios: string[] };
    const first = j.audios?.[0];
    if (!first) throw new Error('Sarvam TTS: empty audios array');
    return { audio: Buffer.from(first, 'base64'), mimeType: 'audio/wav' };
  },
};

export const sarvamTranslate: Translator = {
  async translate(text, { from, to }) {
    if (from === to) return text;
    // Sarvam 400s on empty input (common when STT returned nothing on a silent clip).
    // Short-circuit so booth-turn can keep going instead of surfacing a 500 to the kiosk.
    if (!text || !text.trim()) return '';
    const r = await fetch(`${BASE}/translate`, {
      method: 'POST',
      headers: {
        'api-subscription-key': key(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        input: text,
        source_language_code: from,
        target_language_code: to,
        model: process.env.SARVAM_TRANSLATE_MODEL,
      }),
    });
    if (!r.ok) throw new Error(`Sarvam translate ${r.status}: ${await r.text()}`);
    return ((await r.json()) as { translated_text: string }).translated_text;
  },
};
