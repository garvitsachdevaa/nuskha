import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { TextToSpeech } from './types';
import { speakableText } from './speakable';

const extFor = (mimeType: string): string =>
  mimeType.includes('mpeg') ? 'mp3' : mimeType.includes('ogg') ? 'ogg' : 'wav';

function ttsDir(): string {
  return join(process.env.STORAGE_DIR || './storage', 'tts');
}

/**
 * Wrap a TextToSpeech so identical (provider, language, voice, text) returns the stored audio file.
 * On a miss, the text is first made speakable (medicine names and units in the patient's script), so
 * every spoken output (booth, preview, calls, reminders) pronounces them properly.
 */
export function cachedTts(provider: string, inner: TextToSpeech): TextToSpeech {
  return {
    async tts(text, opts) {
      const key = createHash('sha256')
        .update(JSON.stringify({ provider, language: opts.language, voice: opts.voice ?? '', text, speech: 2 })) // 2: speakable text
        .digest('hex');
      const dir = ttsDir();
      await mkdir(dir, { recursive: true });

      for (const ext of ['mp3', 'wav', 'ogg'] as const) {
        const p = join(dir, `${key}.${ext}`);
        try {
          await stat(p);
          const audio = await readFile(p);
          const mimeType = ext === 'mp3' ? 'audio/mpeg' : ext === 'ogg' ? 'audio/ogg' : 'audio/wav';
          return { audio, mimeType };
        } catch {
          // not cached in this format; keep looking
        }
      }

      const res = await inner.tts(await speakableText(text, opts.language), opts);
      const file = join(dir, `${key}.${extFor(res.mimeType)}`);
      try {
        await writeFile(file, res.audio);
      } catch {
        // best-effort: a read-only storage dir should not break playback
      }
      return res;
    },
  };
}
