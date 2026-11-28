import type { LangCode } from './language';
export type UtteranceResponse = {
  transcript: string;
  replyText: string;
  replyAudioUrl: string;
  state: string;
  readBack?: { text: string; field: string };
  emergency?: boolean;
};
export type BoothLang = LangCode;
