import { mockStt, mockTts, mockTranslate } from './speech/mock';
import { llmTranslate } from './speech/llm-translate';
import { mockLlm } from './llm/mock';
import { openaiLlm } from './llm/openai';
import { mockTelephony } from './telephony/mock';
import { mockOcr } from './ocr/mock';
import { mockDevice } from './device/mock';
import { demoDevice } from './device/demo';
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

/** Every vendor (and our TTS cache) reports HTTP failures as "Vendor KIND <status>: …" or with `.status`. */
function httpStatusOf(e: unknown): number | null {
  const s = (e as { status?: unknown } | null)?.status;
  if (typeof s === 'number') return s;
  const m = /\b([45]\d\d)\b:/.exec(e instanceof Error ? e.message : String(e));
  return m ? Number(m[1]) : null;
}

const NETWORK = /fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ECONNRESET|socket hang up|network/i;

/**
 * True when this vendor can't serve us right now: no credits (402), bad or expired key (401/403),
 * rate limit (429), outage (5xx), unreachable, or its key is not set. Another vendor may still work.
 */
export function isProviderUnavailable(e: unknown): boolean {
  if (e instanceof KeyNotSetError) return true;
  const status = httpStatusOf(e);
  if (status !== null) return status === 401 || status === 402 || status === 403 || status === 429 || status >= 500;
  return NETWORK.test(e instanceof Error ? e.message : String(e));
}

/** Every vendor failed: shown as 503 "service unavailable" (not a 500), with the last vendor's reason. */
export class ProviderUnavailableError extends Error {
  constructor(public feature: string, public reason: string) {
    super(`${feature} is unavailable right now: ${reason}`);
  }
}

/** Vendors that recently could not serve us (no credits, bad key, outage): skipped until the time given. */
const benched = new Map<string, number>();
const BENCH_MS = 10 * 60_000;
export const resetProviderBench = () => benched.clear();

/**
 * Auto mode with more than one key set: try the vendors in order. A vendor that fails with an HTTP
 * error or is unreachable hands the call to the next one (a 4xx about the input may be fine elsewhere);
 * one that can't serve us at all (see isProviderUnavailable) is also skipped for 10 minutes, so calls
 * don't keep waiting on it. Errors from our own code are not retried.
 */
function failover<T extends object>(kind: string, feature: string, chain: { name: string; make: () => T }[]): T {
  return new Proxy({} as T, {
    get: (_t, prop) => {
      if (typeof prop === 'symbol' || prop === 'then') return undefined; // not a promise
      return async (...args: unknown[]) => {
        const now = Date.now();
        const live = chain.filter((c) => (benched.get(`${kind}:${c.name}`) ?? 0) <= now);
        let last: unknown = null;
        for (const c of live.length ? live : chain) {
          const impl = c.make() as Record<string, unknown>;
          const fn = impl[prop];
          if (typeof fn !== 'function') continue;
          try {
            return await (fn as (...a: unknown[]) => Promise<unknown>).apply(impl, args);
          } catch (e) {
            const vendorFailure = e instanceof KeyNotSetError || httpStatusOf(e) !== null || NETWORK.test(e instanceof Error ? e.message : String(e));
            if (!vendorFailure) throw e;
            last = e;
            if (isProviderUnavailable(e)) benched.set(`${kind}:${c.name}`, Date.now() + BENCH_MS);
            console.warn(`[providers] ${feature} via ${c.name} failed (${(e instanceof Error ? e.message : String(e)).slice(0, 120)}); trying the next provider`);
          }
        }
        const reason = last instanceof Error ? last.message.slice(0, 200) : 'no provider could be reached';
        throw new ProviderUnavailableError(feature, reason);
      };
    },
  });
}

function choose<T extends object>(
  reg: Reg<T>,
  mode: string | undefined,
  auto: { name: string; key: string }[],
  missing: () => T,
  kind = 'provider',
  feature = 'This feature',
): T {
  const m = (mode || 'auto').trim();
  if (m === 'auto') {
    const hits = auto.filter((a) => reg[a.name] && isKeySet(a.key));
    if (hits.length === 0) return missing();
    if (hits.length === 1) return reg[hits[0]!.name]!();
    return failover(kind, feature, hits.map((h) => ({ name: h.name, make: reg[h.name]! })));
  }
  const f = reg[m];
  if (!f) throw new Error(`Unknown provider "${m}". Check your .env`);
  return f(); // an explicitly chosen vendor still throws KeyNotSetError at call time if its key is missing
}

export const providers = {
  stt: () =>
    choose(stt, process.env.STT_PROVIDER,
      [{ name: 'sarvam', key: 'SARVAM_API_KEY' }, { name: 'openai', key: 'OPENAI_API_KEY' }, { name: 'elevenlabs', key: 'ELEVENLABS_API_KEY' }],
      () => keyNotSetStub<SpeechToText>('SARVAM_API_KEY or OPENAI_API_KEY', 'Speech recognition'), 'stt', 'Speech recognition'),
  tts: () =>
    choose(tts, process.env.TTS_PROVIDER,
      [{ name: 'sarvam', key: 'SARVAM_API_KEY' }, { name: 'elevenlabs', key: 'ELEVENLABS_API_KEY' }, { name: 'openai', key: 'OPENAI_API_KEY' }],
      () => keyNotSetStub<TextToSpeech>('SARVAM_API_KEY or OPENAI_API_KEY', 'Spoken replies'), 'tts', 'Spoken replies'),
  translate: () =>
    choose(translate, process.env.TRANSLATE_PROVIDER,
      [{ name: 'sarvam', key: 'SARVAM_API_KEY' }, { name: 'llm', key: 'OPENAI_API_KEY' }],
      () => keyNotSetStub<Translator>('SARVAM_API_KEY or OPENAI_API_KEY', 'Translation'), 'translate', 'Translation'),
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
  // mock: fixed reading (tests). Otherwise, in demo mode "Read from device" gives a demo reading;
  // outside demo mode there is no device yet and the operator types the readings.
  device: () =>
    process.env.DEVICE_PROVIDER === 'mock' ? mockDevice : process.env.DEMO_MODE !== 'false' ? demoDevice : manualDevice,
};
