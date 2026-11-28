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
