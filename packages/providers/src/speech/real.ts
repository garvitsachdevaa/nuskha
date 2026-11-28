import { registerStt, registerTts, registerTranslate } from '../factory';
import { sarvamStt, sarvamTts, sarvamTranslate } from './sarvam';
import { elevenTts, elevenStt } from './elevenlabs';
import { openaiStt, openaiTts } from './openai-speech';
import { cachedTts } from './cache';

registerStt('sarvam', () => sarvamStt);
registerStt('openai', () => openaiStt);
registerStt('elevenlabs', () => elevenStt);

registerTts('sarvam', () => cachedTts('sarvam', sarvamTts));
registerTts('elevenlabs', () => cachedTts('elevenlabs', elevenTts));
registerTts('openai', () => cachedTts('openai', openaiTts));

registerTranslate('sarvam', () => sarvamTranslate);
