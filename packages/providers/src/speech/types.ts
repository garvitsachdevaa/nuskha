import type { LangCode } from '@nuskha/contracts';
export interface SttResult { text: string; language: LangCode; confidence: number }
export interface SpeechToText {
  stt(audio: Buffer, opts: { language?: LangCode; mimeType: string }): Promise<SttResult>;
}
export interface TextToSpeech {
  tts(text: string, opts: { language: LangCode; voice?: string }): Promise<{ audio: Buffer; mimeType: string }>;
}
export interface Translator {
  translate(text: string, opts: { from: LangCode; to: LangCode }): Promise<string>;
}
