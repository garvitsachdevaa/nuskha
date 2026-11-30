import type { LangCode } from '@nuskha/contracts';
export interface SttResult { text: string; language: LangCode; confidence: number }
export interface SpeechToText {
  stt(audio: Buffer, opts: { language?: LangCode; mimeType: string }): Promise<SttResult>;
}
export interface TextToSpeech {
  tts(text: string, opts: { language: LangCode; voice?: string }): Promise<{ audio: Buffer; mimeType: string }>;
}
/**
 * Who a translated text is said to and what kind of text it is, so the translation keeps the meaning
 * ("No vomiting" is a fact, not an order) and addresses the patient with the right gender and respect.
 * Translators that can't use it (e.g. Sarvam) ignore it.
 */
export type TranslateContext = {
  addressee?: { sex?: 'MALE' | 'FEMALE' | 'OTHER'; age?: number };
  /**
   * reply: the assistant speaking to the patient (questions, acknowledgements, read-backs);
   * points: facts the patient told us about their own health, one per line;
   * instructions: a doctor's advice and how to take medicines;
   * call: phone-call phrases (the patient's gender isn't known to the template).
   */
  kind?: 'reply' | 'points' | 'instructions' | 'call';
};
export interface Translator {
  translate(text: string, opts: { from: LangCode; to: LangCode; context?: TranslateContext }): Promise<string>;
}
