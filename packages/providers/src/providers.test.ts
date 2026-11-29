import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { SymptomJsonSchema } from '@nuskha/contracts';
import {
  providers,
  keyStatus,
  isKeySet,
  KeyNotSetError,
  MOCK_FIXTURES,
  KEY_FEATURES,
} from './index';
import { mockTelephony } from './telephony/mock';

const ENV_VARS = [
  ...Object.keys(KEY_FEATURES),
  'STT_PROVIDER', 'TTS_PROVIDER', 'TRANSLATE_PROVIDER', 'LLM_PROVIDER', 'OCR_PROVIDER', 'TELEPHONY_PROVIDER',
];
let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = Object.fromEntries(ENV_VARS.map((k) => [k, process.env[k]]));
  for (const k of ENV_VARS) delete process.env[k];
});
afterEach(() => {
  for (const k of ENV_VARS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe('mock LLM', () => {
  it('returns a schema-valid intake fixture when LLM_PROVIDER=mock', async () => {
    process.env.LLM_PROVIDER = 'mock';
    const out = await providers.llm().json({
      tier: 'fast',
      system: '#agent:intake\nExtract symptoms.',
      user: 'I have chest burning for three days',
      schema: SymptomJsonSchema,
    });
    expect(out.symptoms[0]?.name).toBe('chest burning');
    expect(out.symptoms[0]?.duration).toBe('3 days');
  });

  it('keyword variants: a fever-with-rash complaint gets the fever + rash intake (demo radar case)', async () => {
    process.env.LLM_PROVIDER = 'mock';
    const ask = (user: string) =>
      providers.llm().json({ tier: 'fast', system: '#agent:intake', user, schema: SymptomJsonSchema });
    const rash = await ask('I have fever and a RASH since yesterday');
    expect(rash.symptoms.map((s) => s.name)).toEqual(['fever', 'rash']);
    const telugu = await ask('జ్వరం, ఒంటి మీద దద్దుర్లు');
    expect(telugu.symptoms.map((s) => s.name)).toEqual(['fever', 'rash']);
    const other = await ask('stomach ache');
    expect(other.symptoms[0]?.name).toBe('chest burning'); // the default fixture, unchanged
  });

  it('rejects a prompt without an #agent tag', async () => {
    process.env.LLM_PROVIDER = 'mock';
    await expect(
      providers.llm().json({ tier: 'fast', system: 'no tag', user: 'x', schema: z.object({}) }),
    ).rejects.toThrow(/agent/);
  });

  it('has a fixture for every agent named in the guides', () => {
    for (const a of [
      'intake', 'redflag', 'question-planner', 'report-summary', 'case-summary', 'cross-question',
      'rx-structurer', 'patient-explainer', 'followup', 'teachback', 'radar-mapper',
    ]) {
      expect(MOCK_FIXTURES[a], a).toBeDefined();
    }
  });
});

describe('zero-key mode (auto, no keys)', () => {
  it('importing providers did not crash, and every key reports set: false', () => {
    expect(keyStatus().every((k) => k.set === false)).toBe(true);
    // booleans only, never values
    for (const k of keyStatus()) expect(Object.keys(k).sort()).toEqual(['feature', 'key', 'set']);
  });

  it('llm, stt and ocr reject with KeyNotSetError instead of crashing', async () => {
    await expect(
      providers.llm().json({ tier: 'fast', system: '#agent:intake', user: 'x', schema: SymptomJsonSchema }),
    ).rejects.toBeInstanceOf(KeyNotSetError);
    await expect(providers.stt().stt(Buffer.from([]), { mimeType: 'audio/webm' })).rejects.toBeInstanceOf(
      KeyNotSetError,
    );
    await expect(providers.ocr().ocr(Buffer.from([]), 'image/png')).rejects.toBeInstanceOf(KeyNotSetError);
    await expect(providers.tts().tts('hi', { language: 'hi-IN' })).rejects.toBeInstanceOf(KeyNotSetError);
    await expect(
      providers.translate().translate('hi', { from: 'en-IN', to: 'te-IN' }),
    ).rejects.toBeInstanceOf(KeyNotSetError);
  });

  it('KeyNotSetError names the key and the feature', async () => {
    const err = await providers
      .llm()
      .json({ tier: 'fast', system: '#agent:intake', user: 'x', schema: SymptomJsonSchema })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(KeyNotSetError);
    expect((err as KeyNotSetError).keyName).toBe('OPENAI_API_KEY');
    expect((err as KeyNotSetError).feature).toBe('AI assistant');
  });

  it('telephony falls back to the phone simulator', () => {
    expect(providers.telephony()).toBe(mockTelephony);
  });

  it('placeholder values like your-openai-api-key count as not set', () => {
    process.env.OPENAI_API_KEY = 'your-openai-api-key';
    expect(isKeySet('OPENAI_API_KEY')).toBe(false);
    expect(keyStatus().find((k) => k.key === 'OPENAI_API_KEY')?.set).toBe(false);
    process.env.OPENAI_API_KEY = '   ';
    expect(isKeySet('OPENAI_API_KEY')).toBe(false);
  });

  it('a real-looking key counts as set (value never exposed)', () => {
    process.env.OPENAI_API_KEY = 'test-value-not-a-real-key';
    expect(isKeySet('OPENAI_API_KEY')).toBe(true);
    expect(JSON.stringify(keyStatus())).not.toContain('test-value-not-a-real-key');
  });

  it('an explicitly chosen vendor without its key still throws KeyNotSetError at call time', async () => {
    process.env.LLM_PROVIDER = 'openai';
    await expect(
      providers.llm().json({ tier: 'fast', system: '#agent:intake', user: 'x', schema: SymptomJsonSchema }),
    ).rejects.toBeInstanceOf(KeyNotSetError);
  });
});

describe('mock speech and telephony', () => {
  it('mock STT, TTS and translate work with no keys', async () => {
    process.env.STT_PROVIDER = 'mock';
    process.env.TTS_PROVIDER = 'mock';
    process.env.TRANSLATE_PROVIDER = 'mock';
    const s = await providers.stt().stt(Buffer.from([1, 2, 3]), { mimeType: 'audio/webm', language: 'te-IN' });
    expect(s.text.length).toBeGreaterThan(0);
    const t = await providers.tts().tts('hello', { language: 'te-IN' });
    expect(t.audio.subarray(0, 4).toString()).toBe('RIFF');
    expect(t.audio.length).toBe(44 + 0.3 * 16000 * 2);
    expect(await providers.translate().translate('hello', { from: 'en-IN', to: 'te-IN' })).toBe('[te-IN] hello');
  });

  it('mock telephony never throws when the worker is down', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    process.env.REALTIME_INTERNAL_URL = 'http://127.0.0.1:9'; // nothing listens here
    await expect(
      providers.telephony().placeCall({ callId: 'c1', patientId: 'p1', to: '9000000001', language: 'te-IN' }),
    ).resolves.toBeUndefined();
    delete process.env.REALTIME_INTERNAL_URL;
    warn.mockRestore();
  });
});
