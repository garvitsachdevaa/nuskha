import type { SpeechToText, TextToSpeech } from './types';
import type { LangCode } from '@nuskha/contracts';
import { KeyNotSetError, requireKey } from '../keys';
import { toWav16k } from './audio';

const BASE = 'https://api.elevenlabs.io/v1';

function voiceFor(language: LangCode): string {
  const id =
    language === 'te-IN'
      ? process.env.ELEVENLABS_VOICE_ID_TE
      : process.env.ELEVENLABS_VOICE_ID_HI;
  const trimmed = id?.trim();
  if (!trimmed || /^your-/i.test(trimmed)) {
    // A missing voice id is configuration, like a missing key: KeyNotSetError lets auto mode
    // fall through to the next TTS vendor instead of failing the whole spoken reply.
    throw new KeyNotSetError(`ELEVENLABS_VOICE_ID_${language === 'te-IN' ? 'TE' : 'HI'}`, `ElevenLabs voice for ${language}`);
  }
  return trimmed;
}

export const elevenTts: TextToSpeech = {
  async tts(text, { language, voice }) {
    const id = voice ?? voiceFor(language);
    const r = await fetch(
      `${BASE}/text-to-speech/${encodeURIComponent(id)}?output_format=mp3_44100_128`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': requireKey('ELEVENLABS_API_KEY', 'ElevenLabs voices'),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text, model_id: process.env.ELEVENLABS_TTS_MODEL }),
      },
    );
    if (!r.ok) throw new Error(`ElevenLabs TTS ${r.status}: ${await r.text()}`);
    return { audio: Buffer.from(await r.arrayBuffer()), mimeType: 'audio/mpeg' };
  },
};

/** Optional: ElevenLabs Scribe speech-to-text. Field names vary; verify in the current docs. */
export const elevenStt: SpeechToText = {
  async stt(audio, { language, mimeType }) {
    const wav = mimeType.includes('wav') ? audio : await toWav16k(audio);
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'audio.wav');
    form.append('model_id', process.env.ELEVENLABS_STT_MODEL ?? 'scribe_v1');
    if (language) form.append('language_code', language.split('-')[0]!);
    const r = await fetch(`${BASE}/speech-to-text`, {
      method: 'POST',
      headers: { 'xi-api-key': requireKey('ELEVENLABS_API_KEY', 'ElevenLabs speech-to-text') },
      body: form,
    });
    if (!r.ok) throw new Error(`ElevenLabs STT ${r.status}: ${await r.text()}`);
    const j = (await r.json()) as { text?: string; transcript?: string; language_code?: string };
    const text = j.text ?? j.transcript ?? '';
    return { text, language: (language ?? 'hi-IN') as LangCode, confidence: 0.8 };
  },
};
