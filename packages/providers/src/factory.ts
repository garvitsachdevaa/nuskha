import { mockStt, mockTts, mockTranslate } from './speech/mock';
import { llmTranslate } from './speech/llm-translate';
import { mockLlm } from './llm/mock';
import { openaiLlm } from './llm/openai';
import { mockTelephony } from './telephony/mock';
import { mockOcr } from './ocr/mock';
import { mockDevice } from './device/mock';
import { manualDevice } from './device/manual';
import { isKeySet, KeyNotSetError } from './keys';
import type { SpeechToText, TextToSpeech, Translator } from './speech/types';
import type { LlmProvider } from './llm/types';
import type { TelephonyProvider } from './telephony/types';
import type { OcrProvider } from './ocr/types';

type Reg<T> = Record<string, () => T>;
// Real speech providers are registered by Dev (D1: sarvam, openai, elevenlabs), OCR by Dev (D6: openai),
// telephony by Abhinav (A8: exotel, twilio).
const stt: Reg<SpeechToText> = { mock: () => mockStt };
const tts: Reg<TextToSpeech> = { mock: () => mockTts };
const translate: Reg<Translator> = { mock: () => mockTranslate, llm: () => llmTranslate };
const llm: Reg<LlmProvider> = { mock: () => mockLlm, openai: () => openaiLlm };
const ocr: Reg<OcrProvider> = { mock: () => mockOcr };
const telephony: Reg<TelephonyProvider> = { mock: () => mockTelephony, simulator: () => mockTelephony };

export const registerStt = (n: string, f: () => SpeechToText) => { stt[n] = f; };
export const registerTts = (n: string, f: () => TextToSpeech) => { tts[n] = f; };
export const registerTranslate = (n: string, f: () => Translator) => { translate[n] = f; };
export const registerOcr = (n: string, f: () => OcrProvider) => { ocr[n] = f; };
export const registerTelephony = (n: string, f: () => TelephonyProvider) => { telephony[n] = f; };

/** A stand-in whose every method rejects with KeyNotSetError. */
export function keyNotSetStub<T extends object>(keyName: string, feature: string): T {
  return new Proxy({} as T, {
    get: () => async () => {
      throw new KeyNotSetError(keyName, feature);
    },
  });
}

function choose<T>(
  reg: Reg<T>,
  mode: string | undefined,
  auto: { name: string; key: string }[],
  missing: () => T,
): T {
  const m = (mode || 'auto').trim();
  if (m === 'auto') {
    const hit = auto.find((a) => reg[a.name] && isKeySet(a.key));
    return hit ? reg[hit.name]!() : missing();
  }
  const f = reg[m];
  if (!f) throw new Error(`Unknown provider "${m}". Check your .env`);
  return f(); // an explicitly chosen vendor still throws KeyNotSetError at call time if its key is missing
}

export const providers = {
  stt: () =>
    choose(stt, process.env.STT_PROVIDER,
      [{ name: 'sarvam', key: 'SARVAM_API_KEY' }, { name: 'openai', key: 'OPENAI_API_KEY' }, { name: 'elevenlabs', key: 'ELEVENLABS_API_KEY' }],
      () => keyNotSetStub<SpeechToText>('SARVAM_API_KEY or OPENAI_API_KEY', 'Speech recognition')),
  tts: () =>
    choose(tts, process.env.TTS_PROVIDER,
      [{ name: 'sarvam', key: 'SARVAM_API_KEY' }, { name: 'elevenlabs', key: 'ELEVENLABS_API_KEY' }, { name: 'openai', key: 'OPENAI_API_KEY' }],
      () => keyNotSetStub<TextToSpeech>('SARVAM_API_KEY or OPENAI_API_KEY', 'Spoken replies')),
  translate: () =>
    choose(translate, process.env.TRANSLATE_PROVIDER,
      [{ name: 'sarvam', key: 'SARVAM_API_KEY' }, { name: 'llm', key: 'OPENAI_API_KEY' }],
      () => keyNotSetStub<Translator>('SARVAM_API_KEY or OPENAI_API_KEY', 'Translation')),
  llm: () =>
    choose(llm, process.env.LLM_PROVIDER,
      [{ name: 'openai', key: 'OPENAI_API_KEY' }],
      () => keyNotSetStub<LlmProvider>('OPENAI_API_KEY', 'AI assistant')),
  ocr: () =>
    choose(ocr, process.env.OCR_PROVIDER,
      [{ name: 'openai', key: 'OPENAI_API_KEY' }],
      () => keyNotSetStub<OcrProvider>('OPENAI_API_KEY', 'Report reading')),
  telephony: () =>
    choose(telephony, process.env.TELEPHONY_PROVIDER,
      [{ name: 'exotel', key: 'EXOTEL_TOKEN' }, { name: 'twilio', key: 'TWILIO_AUTH_TOKEN' }],
      () => mockTelephony), // no telephony key → phone simulator (not an error)
  device: () => (process.env.DEVICE_PROVIDER === 'mock' ? mockDevice : manualDevice),
};
