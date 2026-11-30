import ffmpegPath from 'ffmpeg-static';
import { spawn } from 'node:child_process';

/** Convert arbitrary browser audio (webm/opus, m4a, mp3, ...) to 16 kHz mono 16-bit WAV. */
export function toWav16k(input: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) {
      reject(new Error('ffmpeg-static did not provide a binary path on this platform'));
      return;
    }
    const p = spawn(ffmpegPath as unknown as string, [
      '-i', 'pipe:0',
      '-ac', '1',
      '-ar', '16000',
      '-f', 'wav',
      'pipe:1',
    ]);
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    p.stdout.on('data', (c: Buffer) => out.push(c));
    p.stderr.on('data', (c: Buffer) => err.push(c));
    p.on('error', reject);
    p.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(out));
      else reject(new Error(`ffmpeg exit ${code}: ${Buffer.concat(err).toString().slice(-400)}`));
    });
    p.stdin.end(input);
  });
}

const RATE = 16000; // toWav16k output: 16 kHz, mono, 16-bit PCM
const BYTES_PER_SEC = RATE * 2;
/** Energy of a 100 ms slice at ~1% of full volume: anything below counts as a real pause. */
const QUIET_ENERGY = 300 * 300 * (RATE / 10);

/** PCM bytes of a WAV: everything after the "data" chunk header (ffmpeg may add LIST chunks). */
function pcmOf(wav: Buffer): Buffer {
  let off = 12; // after "RIFF" <size> "WAVE"
  while (off + 8 <= wav.length) {
    const id = wav.toString('ascii', off, off + 4);
    const size = wav.readUInt32LE(off + 4);
    if (id === 'data') return wav.subarray(off + 8); // piped ffmpeg output can leave size unset: take the rest
    off += 8 + size + (size % 2);
  }
  return wav.subarray(Math.min(44, wav.length));
}

/** A standard 44-byte header + PCM for 16 kHz mono 16-bit audio. */
function wavOf(pcm: Buffer): Buffer {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'ascii');
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write('WAVE', 8, 'ascii');
  h.write('fmt ', 12, 'ascii');
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(BYTES_PER_SEC, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36, 'ascii');
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

/** Seconds of audio in a toWav16k() WAV. */
export function wavSeconds(wav: Buffer): number {
  return pcmOf(wav).length / BYTES_PER_SEC;
}

/**
 * Split a toWav16k() WAV into pieces of at most `maxSeconds` (speech-to-text APIs such as Sarvam's
 * reject clips over 30 s). Each cut is made at the quietest 100 ms in the last 10 s before the
 * limit: in 10 s of normal speech there is practically always a real pause, so words are not sliced. Returns the input unchanged when it is already short enough.
 */
export function splitWav16k(wav: Buffer, maxSeconds = 25): Buffer[] {
  const pcm = pcmOf(wav);
  const max = Math.floor(maxSeconds * BYTES_PER_SEC) & ~1;
  if (pcm.length <= max) return [wav];
  const win = Math.floor(0.1 * BYTES_PER_SEC) & ~1; // 100 ms
  const search = Math.floor(10 * BYTES_PER_SEC) & ~1; // look back 10 s for a real pause
  const energy = (from: number) => {
    let s = 0;
    for (let i = from; i + 1 < from + win && i + 1 < pcm.length; i += 2) {
      const v = pcm.readInt16LE(i);
      s += v * v;
    }
    return s;
  };
  const parts: Buffer[] = [];
  let start = 0;
  while (pcm.length - start > max) {
    // Find the quietest slice, then cut at the LATEST slice that is about as quiet (or truly
    // silent), so pieces stay as long as possible and fewer requests are needed.
    const from = Math.max(start, start + max - search);
    const slices: { at: number; e: number }[] = [];
    for (let at = from; at + win <= start + max; at += win) slices.push({ at, e: energy(at) });
    const min = Math.min(...slices.map((x) => x.e));
    const quiet = Math.max(min * 2, QUIET_ENERGY);
    const pick = [...slices].reverse().find((x) => x.e <= quiet) ?? slices[slices.length - 1]!;
    const cut = (pick.at + win / 2) & ~1;
    parts.push(wavOf(pcm.subarray(start, cut)));
    start = cut;
  }
  parts.push(wavOf(pcm.subarray(start)));
  return parts;
}
