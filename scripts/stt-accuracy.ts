/**
 * Measure STT word-error rate on a folder of voice samples.
 *
 *   pnpm tsx scripts/stt-accuracy.ts
 *
 * Reads storage/samples/<name>.{wav,webm,mp3,m4a,ogg} paired with <name>.txt
 * (the ground truth). Runs the currently-configured STT provider (STT_PROVIDER
 * = auto|mock|sarvam|openai|elevenlabs) and prints WER per file + an average.
 *
 * Optional: SAMPLES_LANG defaults to te-IN; override per file by naming it
 * "<name>.hi-IN.wav" etc.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, extname, basename } from 'node:path';
import type { LangCode } from '@nuskha/contracts';
import { providers } from '../packages/providers/src/factory';

const AUDIO_EXT = new Set(['.wav', '.webm', '.mp3', '.m4a', '.ogg', '.flac']);
const MIME: Record<string, string> = {
  '.wav': 'audio/wav',
  '.webm': 'audio/webm',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
};

function tokenise(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[.,!?;:"'\-_/()\[\]]/g, ' ')
    .split(/\s+/u)
    .filter(Boolean);
}

/** Word error rate = (substitutions + deletions + insertions) / #ref words. */
function wer(refText: string, hypText: string): number {
  const ref = tokenise(refText);
  const hyp = tokenise(hypText);
  const n = ref.length;
  const m = hyp.length;
  if (n === 0) return m === 0 ? 0 : 1;
  const d: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 0; i <= n; i++) d[i]![0] = i;
  for (let j = 0; j <= m; j++) d[0]![j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + cost,
      );
    }
  }
  return d[n]![m]! / n;
}

function langOf(name: string, defaultLang: LangCode): LangCode {
  const parts = name.split('.');
  if (parts.length >= 3) {
    const tag = parts[parts.length - 2]!;
    if (/^[a-z]{2}-[A-Z]{2}$/.test(tag)) return tag as LangCode;
  }
  return defaultLang;
}

async function main() {
  const dir = join(process.env.STORAGE_DIR || './storage', 'samples');
  const defaultLang = (process.env.SAMPLES_LANG || 'te-IN') as LangCode;
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch {
    console.error(`no samples at ${dir}. Drop wav + matching .txt pairs there and retry.`);
    process.exitCode = 1;
    return;
  }

  const stt = providers.stt();
  const rows: { file: string; wer: number }[] = [];

  for (const file of entries.sort()) {
    const ext = extname(file).toLowerCase();
    if (!AUDIO_EXT.has(ext)) continue;
    const stem = basename(file, ext);
    const groundTruthPath = join(dir, `${stem.split('.')[0]}.txt`);
    let truth: string;
    try {
      truth = (await readFile(groundTruthPath, 'utf8')).trim();
    } catch {
      console.warn(`skip ${file}: no ground truth ${groundTruthPath}`);
      continue;
    }
    const audio = await readFile(join(dir, file));
    const language = langOf(stem, defaultLang);
    try {
      const r = await stt.stt(audio, { mimeType: MIME[ext]!, language });
      const w = wer(truth, r.text);
      rows.push({ file, wer: w });
      console.log(`${file.padEnd(40)} WER=${(w * 100).toFixed(1)}%  "${r.text.slice(0, 80)}"`);
    } catch (e) {
      console.error(`FAIL ${file}: ${(e as Error).message}`);
    }
  }

  if (rows.length === 0) {
    console.error('No samples transcribed.');
    process.exitCode = 1;
    return;
  }
  const avg = rows.reduce((a, r) => a + r.wer, 0) / rows.length;
  console.log(`\nFiles: ${rows.length}   Average WER: ${(avg * 100).toFixed(1)}%`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
