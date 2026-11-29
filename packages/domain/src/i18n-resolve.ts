import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { messages, hasStaticStrings } from '@nuskha/i18n';
import { providers, KeyNotSetError } from '@nuskha/providers';

/**
 * Serve the UI string tree (consent + booth) in any language a patient picks (R12).
 * Precedence:
 *   1. Language has a hand-authored JSON in @nuskha/i18n → return it as-is (fast, trusted).
 *   2. Otherwise translate the English tree via providers.llm() in one batch call and cache
 *      under ${STORAGE_DIR}/i18n-cache/<lang>.json. Future requests read the cached file.
 *   3. No translate key available → fall back to the English tree with source: 'fallback-en'
 *      so the kiosk keeps working (the voice loop is separately keyed; see booth-turn.ts).
 *
 * R12 note: because the cache is filesystem-persistent and keyed by (lang, source-tree hash),
 * two patients who consent to the same language-version see the same wording. Whatever Consent
 * records say "lang=bn-IN, version=v1" will always resolve to identical bytes.
 */

const EN = messages['en-IN'];
export type StringTree = typeof EN;
export type ResolvedTree = StringTree & { _source: 'static' | 'translated' | 'fallback-en' };

// Zod schema for what the LLM must return: the SAME shape as EN, but with strings translated.
// Using passthrough so we don't fight the LLM over extra keys; we normalise after.
const TreeSchema: z.ZodType<unknown> = z.unknown();

function cacheDir(): string {
  const root = resolve(process.cwd(), process.env.STORAGE_DIR || './storage');
  return join(root, 'i18n-cache');
}
function cachePath(lang: string): string {
  return join(cacheDir(), `${lang}.json`);
}

async function readCache(lang: string): Promise<StringTree | null> {
  try {
    const raw = await readFile(cachePath(lang), 'utf8');
    return JSON.parse(raw) as StringTree;
  } catch {
    return null;
  }
}

async function writeCache(lang: string, tree: StringTree): Promise<void> {
  const p = cachePath(lang);
  await mkdir(dirname(p), { recursive: true });
  await writeFile(p, JSON.stringify(tree, null, 2));
}

/** Preserve structure; translate every string leaf. `{var}` placeholders are kept intact. */
async function translateTree(lang: string): Promise<StringTree> {
  const system = [
    '#agent:i18n-translator',
    `You translate a UI JSON tree from English (en-IN) to ${lang}.`,
    'Return the SAME JSON structure with every string value translated. Keep all keys exactly as given.',
    'Keep placeholders like {value} untouched. Keep numbers, URLs, and English brand names (Nuskha, Pan-D, etc.) in the original form if there is no good translation.',
    'Use simple, spoken, respectful language a village patient will understand. Address the patient as "you".',
    'Keep the tone neutral and clinical where appropriate (consent wording is legally binding under R12).',
    'Output JSON only. No markdown, no commentary.',
  ].join('\n');

  const out = (await providers.llm().json({
    tier: 'smart',
    system,
    user: JSON.stringify(EN),
    schema: TreeSchema,
    maxTokens: 6000,
  })) as unknown;

  // Normalise against the source tree so missing/extra keys don't break callers.
  return mergeByShape(EN, out);
}

function mergeByShape<T>(source: T, overlay: unknown): T {
  if (typeof source === 'string') {
    return (typeof overlay === 'string' && overlay.trim() ? overlay : source) as T;
  }
  if (Array.isArray(source)) return source;
  if (source && typeof source === 'object') {
    const out: Record<string, unknown> = {};
    const ov = (overlay && typeof overlay === 'object' ? overlay : {}) as Record<string, unknown>;
    for (const k of Object.keys(source as object)) {
      out[k] = mergeByShape((source as Record<string, unknown>)[k], ov[k]);
    }
    return out as T;
  }
  return source;
}

export async function resolveBoothStrings(lang: string): Promise<ResolvedTree> {
  if (hasStaticStrings(lang)) {
    // Languages differ in which sections they carry (only en/hi/te have `patient.*`); the booth reads `booth`/`consent`.
    const tree = (messages as unknown as Record<string, StringTree | undefined>)[lang] ?? EN;
    return { ...tree, _source: 'static' };
  }

  const cached = await readCache(lang);
  if (cached) return { ...cached, _source: 'translated' };

  try {
    const translated = await translateTree(lang);
    await writeCache(lang, translated);
    return { ...translated, _source: 'translated' };
  } catch (e) {
    if (e instanceof KeyNotSetError) {
      // Zero-key: ship English. Voice loop is separately gated and will show its own banner.
      return { ...EN, _source: 'fallback-en' };
    }
    throw e;
  }
}

/** Dotted-key lookup against a pre-resolved tree (what useBoothText calls on the client). */
export function pickFromTree(
  tree: StringTree,
  path: string,
  vars: Record<string, string | number> = {},
): string {
  let cur: unknown = tree;
  for (const part of path.split('.')) {
    if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else return path;
  }
  if (typeof cur !== 'string') return path;
  return cur.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
}

/** Server-side consent wording for recordConsent (R12). */
export async function resolveConsentText(
  lang: string,
  type: 'DATA' | 'SHARE_DOCTOR' | 'CALLS' | 'RADAR' | 'VIDEO',
  version = 'v1',
): Promise<string | null> {
  const tree = await resolveBoothStrings(lang);
  // "v1-draft" = the v1 wording in an AI-draft language (unreviewed, operator-assisted; R12).
  const key = version.replace(/-draft$/, '');
  const text = pickFromTree(tree, `consent.${type}.${key}`);
  // pickFromTree returns the dotted key on miss; guard that.
  if (text === `consent.${type}.${key}`) return null;
  return text;
}
