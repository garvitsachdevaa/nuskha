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
  isProviderUnavailable,
  ProviderUnavailableError,
  resetProviderBench,
} from './factory';
export { emitRealtime } from './realtime';
export { MOCK_FIXTURES, agentTag } from './llm/mock';
export { MOCK_STT_FIXTURES, silentWav } from './speech/mock';

export type { SpeechToText, TextToSpeech, Translator, SttResult, TranslateContext } from './speech/types';
export { translateForPatient, translateLinesForPatient } from './speech/patient-translate';
export { speakableText } from './speech/speakable';
export { patientRules } from './speech/llm-translate';
export type { LlmProvider, LlmJsonArgs } from './llm/types';
export type { TelephonyProvider, CallSegment, Gather } from './telephony/types';
export type { OcrProvider } from './ocr/types';
export type { DeviceProvider, VitalsHint, VitalsReading } from './device/types';
export { demoDevice } from './device/demo';
