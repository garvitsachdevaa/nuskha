import type { SpeechToText, TextToSpeech, Translator } from './types';

/** Optional fixtures: audio byte length → transcript (tests can register more). */
export const MOCK_STT_FIXTURES: Record<number, string> = {};

const DEFAULT_TEXT = 'I have chest burning for three days';

export const mockStt: SpeechToText = {
  async stt(audio, { language }) {
    const text = MOCK_STT_FIXTURES[audio.length] ?? process.env.MOCK_STT_TEXT ?? DEFAULT_TEXT;
    return { text, language: language ?? 'en-IN', confidence: 0.95 };
  },
};

/** Silent 16-bit mono WAV (default 0.3 s at 16 kHz). */
export function silentWav(seconds = 0.3, sampleRate = 16000): Buffer {
  const samples = Math.round(seconds * sampleRate);
  const dataSize = samples * 2;
  const b = Buffer.alloc(44 + dataSize); // zero-filled = silence
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + dataSize, 4);
  b.write('WAVE', 8);
  b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); // PCM chunk size
  b.writeUInt16LE(1, 20); // format: PCM
  b.writeUInt16LE(1, 22); // channels: mono
  b.writeUInt32LE(sampleRate, 24);
  b.writeUInt32LE(sampleRate * 2, 28); // byte rate
  b.writeUInt16LE(2, 32); // block align
  b.writeUInt16LE(16, 34); // bits per sample
  b.write('data', 36);
  b.writeUInt32LE(dataSize, 40);
  return b;
}

export const mockTts: TextToSpeech = {
  async tts() {
    return { audio: silentWav(), mimeType: 'audio/wav' };
  },
};

// Mock mode returns the English text unchanged. A visible "[te-IN]" tag used to leak onto the
// printout and the patient app; the UI's TranslationPending state shows untranslated text properly.
export const mockTranslate: Translator = {
  async translate(text) {
    return text;
  },
};
