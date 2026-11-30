// Speech/translation helpers for the doctor APIs. All provider calls go through @nuskha/providers,
// so a missing key surfaces as KeyNotSetError (callers decide: 503 via withKeyHandling, or degrade).
import { createHash } from 'node:crypto';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { LANGS, type LangCode } from '@nuskha/contracts';
import { KeyNotSetError, providers, translateForPatient, type TranslateContext } from '@nuskha/providers';
import { STORAGE_ROOT } from '@/lib/storage';

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export const isLang = (v: unknown): v is LangCode => typeof v === 'string' && (LANGS as readonly string[]).includes(v);

/** kind 'PROVIDER': the service is configured but failed / doesn't support this language (not a missing key). */
export type KeyNotice = { key: string; feature: string; kind?: 'KEY' | 'PROVIDER' };
export const noticeOf = (e: KeyNotSetError): KeyNotice => ({ key: e.keyName, feature: e.feature });

/**
 * Reads `{ question, language }` as JSON, or multipart form with `audio` (+ `language`).
 * Spoken questions are transcribed first (throws KeyNotSetError if no speech key).
 */
export async function readQuestion(
  req: Request,
): Promise<{ ok: true; text: string; language: LangCode; spoken: boolean } | { ok: false; error: string }> {
  const type = req.headers.get('content-type') ?? '';
  if (type.includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    if (!form) return { ok: false, error: 'INVALID_FORM' };
    const language = form.get('language');
    if (!isLang(language)) return { ok: false, error: 'INVALID_LANGUAGE' };
    const audio = form.get('audio');
    if (audio instanceof Blob && audio.size > 0) {
      if (audio.size > MAX_AUDIO_BYTES) return { ok: false, error: 'AUDIO_TOO_LARGE' };
      const buf = Buffer.from(await audio.arrayBuffer());
      const r = await providers.stt().stt(buf, { language, mimeType: audio.type || 'audio/webm' });
      const text = r.text.trim();
      return text ? { ok: true, text, language, spoken: true } : { ok: false, error: 'EMPTY_TRANSCRIPT' };
    }
    const text = String(form.get('question') ?? '').trim();
    return text ? { ok: true, text, language, spoken: false } : { ok: false, error: 'EMPTY_QUESTION' };
  }

  const body = (await req.json().catch(() => null)) as { question?: unknown; language?: unknown } | null;
  const language = body?.language ?? 'en-IN';
  if (!isLang(language)) return { ok: false, error: 'INVALID_LANGUAGE' };
  const text = typeof body?.question === 'string' ? body.question.trim() : '';
  if (!text) return { ok: false, error: 'EMPTY_QUESTION' };
  if (text.length > 1000) return { ok: false, error: 'QUESTION_TOO_LONG' };
  return { ok: true, text, language, spoken: false };
}

/**
 * Translate text that is said or shown to the patient: keeps meaning, uses the respectful form and
 * verbs in the patient's gender (see translateForPatient). Throws KeyNotSetError if no key.
 */
export async function translateToPatient(text: string, from: LangCode, to: LangCode, context: TranslateContext): Promise<string> {
  if (from === to) return text;
  return translateForPatient(text, { from, to, context });
}

/** Translate between languages; same language → unchanged. Throws KeyNotSetError if no key. */
export async function translateText(text: string, from: LangCode, to: LangCode): Promise<string> {
  if (from === to) return text;
  return providers.translate().translate(text, { from, to });
}

const EXT: Record<string, string> = { 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/ogg': 'ogg', 'audio/webm': 'webm' };

/**
 * Text-to-speech with a file cache: the same text + language + voice is synthesised once and
 * served from storage/tts/<hash>.<ext> (public to the phone simulator via /api/files/tts/...).
 * Throws KeyNotSetError if no TTS key.
 */
export async function cachedTts(text: string, language: LangCode, voice?: string): Promise<string> {
  const ttsMode = process.env.TTS_PROVIDER || 'auto';
  // The voice is part of the key only when set, so standard-voice files stay shared with the worker's cache.
  const hash = createHash('sha256').update(`${ttsMode}|${language}|${text}${voice ? `|voice:${voice}` : ''}`).digest('hex').slice(0, 32);
  for (const ext of new Set(Object.values(EXT))) {
    const rel = `tts/${hash}.${ext}`;
    try {
      await stat(path.join(STORAGE_ROOT, rel));
      return `/api/files/${rel}`;
    } catch {
      // not cached in this format
    }
  }
  const { audio, mimeType } = await providers.tts().tts(text, { language, ...(voice ? { voice } : {}) });
  const rel = `tts/${hash}.${EXT[mimeType] ?? 'wav'}`;
  await mkdir(path.join(STORAGE_ROOT, 'tts'), { recursive: true });
  await writeFile(path.join(STORAGE_ROOT, rel), audio);
  return `/api/files/${rel}`;
}

/**
 * Runs a provider call. A missing key → `{ notice }` (kind KEY). Any other provider failure (e.g. a language
 * the speech/translation service doesn't support yet) → `{ notice }` (kind PROVIDER), logged, never a 500.
 */
export async function orNotice<T>(fn: () => Promise<T>): Promise<{ value: T; notice?: undefined } | { value?: undefined; notice: KeyNotice }> {
  try {
    return { value: await fn() };
  } catch (e) {
    if (e instanceof KeyNotSetError) return { notice: noticeOf(e) };
    console.warn('[speech] provider call failed:', e instanceof Error ? e.message : e);
    return { notice: { key: 'provider', feature: 'Language service', kind: 'PROVIDER' } };
  }
}

/** For call scripts (A6): cached TTS URL, or '' when TTS is unavailable (captions-only call). */
export async function speakOrSilent(text: string, language: string, voice?: string): Promise<string> {
  if (!isLang(language)) return '';
  const r = await orNotice(() => cachedTts(text, language, voice)); // any failure → captions only
  return r.value ?? '';
}
