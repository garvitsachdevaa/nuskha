import { describe, expect, it } from 'vitest';
import { splitWav16k, wavSeconds } from './audio';

/** 16 kHz mono 16-bit WAV: `seconds` of tone, with 0.5 s silences every 4 s. */
function wav(seconds: number): Buffer {
  const n = Math.round(seconds * 16000);
  const pcm = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const t = i / 16000;
    const silent = t % 4 > 3.5;
    pcm.writeInt16LE(silent ? 0 : Math.round(8000 * Math.sin(2 * Math.PI * 220 * t)), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'ascii'); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8, 'ascii');
  h.write('fmt ', 12, 'ascii'); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36, 'ascii'); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

describe('splitWav16k (long patient stories vs the 30-second speech-to-text limit)', () => {
  it('leaves short clips alone', () => {
    const w = wav(12);
    expect(splitWav16k(w, 25)).toEqual([w]);
  });

  it('splits a 70 s story into pieces under the limit, losing no audio', () => {
    const w = wav(70);
    const parts = splitWav16k(w, 25);
    expect(parts.length).toBe(3);
    for (const p of parts) {
      expect(wavSeconds(p)).toBeLessThanOrEqual(25);
      expect(p.toString('ascii', 0, 4)).toBe('RIFF');
    }
    const total = parts.reduce((s, p) => s + wavSeconds(p), 0);
    expect(total).toBeCloseTo(70, 3);
  });

  it('cuts in a quiet moment, not mid-sound', () => {
    const [first] = splitWav16k(wav(40), 25);
    // Silences sit at x.5–x+1 s every 4 s; the cut must land inside one of those in 15–25 s.
    const s = wavSeconds(first!);
    expect(s).toBeGreaterThanOrEqual(15);
    expect(s).toBeLessThanOrEqual(25);
    expect(s % 4).toBeGreaterThan(3.5);
  });

  it('finds a pause even when the last 3 s before the limit are continuous speech', () => {
    // 40 s of tone with one 0.5 s pause at 18 s: the old 3 s window (22–25 s) had no pause.
    const n = 40 * 16000;
    const pcm = Buffer.alloc(n * 2);
    for (let i = 0; i < n; i++) {
      const t = i / 16000;
      pcm.writeInt16LE(t >= 18 && t < 18.5 ? 0 : Math.round(8000 * Math.sin(2 * Math.PI * 220 * t)), i * 2);
    }
    const w = Buffer.concat([wav(0).subarray(0, 44), pcm]);
    w.writeUInt32LE(pcm.length, 40);
    const s = wavSeconds(splitWav16k(w, 25)[0]!);
    expect(s).toBeGreaterThan(18);
    expect(s).toBeLessThan(18.5);
  });
});
