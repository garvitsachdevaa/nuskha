import OpenAI, { toFile } from 'openai';
import type { SpeechToText, TextToSpeech } from './types';
import type { LangCode } from '@nuskha/contracts';
import { requireKey } from '../keys';
import { toWav16k } from './audio';

let cached: OpenAI | null = null;
function client(): OpenAI {
  const apiKey = requireKey('OPENAI_API_KEY', 'OpenAI speech');
  // Optional OpenAI-compatible proxy base URL (Braintrust, OpenRouter, Azure, …).
  const baseURL = process.env.OPENAI_BASE_URL?.trim() || undefined;
  if (!cached) cached = new OpenAI({ apiKey, ...(baseURL ? { baseURL } : {}) });
  return cached;
}

const iso = (l?: LangCode): string | undefined => (l ? l.split('-')[0] : undefined);

export const openaiStt: SpeechToText = {
  async stt(audio, { language, mimeType }) {
    const wav = mimeType.includes('wav') ? audio : await toWav16k(audio);
    const r = await client().audio.transcriptions.create({
      file: await toFile(wav, 'audio.wav'),
      model: process.env.OPENAI_STT_MODEL || 'gpt-4o-transcribe',
      language: iso(language),
    });
    return {
      text: r.text,
      language: (language ?? 'hi-IN') as LangCode,
      confidence: 0.8,
    };
  },
};

export const openaiTts: TextToSpeech = {
  async tts(text) {
    const r = await client().audio.speech.create({
      model: process.env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts',
      voice: (process.env.OPENAI_TTS_VOICE || 'alloy') as 'alloy',
      input: text,
      response_format: 'mp3',
    });
    return { audio: Buffer.from(await r.arrayBuffer()), mimeType: 'audio/mpeg' };
  },
};
