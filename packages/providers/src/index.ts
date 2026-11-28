// @nuskha/providers: every external service behind an interface, with mocks and a key-aware factory.
// Dev adds `import './speech/real';` and `import './ocr/real';` here (D1, D6).
// Abhinav adds `import './telephony/real';` here (A8).
import './speech/real';
import './ocr/real';
import './telephony/real';
export { KEY_FEATURES, isKeySet, KeyNotSetError, requireKey, keyStatus } from './keys';
export {
  providers,
  keyNotSetStub,
  registerStt,
  registerTts,
  registerTranslate,
  registerOcr,
  registerTelephony,
} from './factory';
export { emitRealtime } from './realtime';
export { MOCK_FIXTURES, agentTag } from './llm/mock';
export { MOCK_STT_FIXTURES, silentWav } from './speech/mock';

export type { SpeechToText, TextToSpeech, Translator, SttResult } from './speech/types';
export type { LlmProvider, LlmJsonArgs } from './llm/types';
export type { TelephonyProvider, CallSegment, Gather } from './telephony/types';
export type { OcrProvider } from './ocr/types';
export type { DeviceProvider, VitalsReading } from './device/types';
