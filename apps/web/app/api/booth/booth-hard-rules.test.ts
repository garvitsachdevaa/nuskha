// Dev's booth hard-rule tests (static). Complements the broader R1-R14 suite in
// packages/domain/src/hard-rules.test.ts; here we specifically guard the booth
// response surface against R3 leaks.
import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const BOOTH_API = join(__dirname, 'sessions');

async function listRouteFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(d: string) {
    for (const entry of await readdir(d, { withFileTypes: true })) {
      const p = join(d, entry.name);
      if (entry.isDirectory()) await walk(p);
      else if (entry.name === 'route.ts') out.push(p);
    }
  }
  await walk(dir);
  return out;
}

describe('R3: booth responses must not leak doctor-only data', () => {
  it('no booth route literal references `considerations` outside a toBoothSafe() call', async () => {
    const files = await listRouteFiles(BOOTH_API);
    expect(files.length).toBeGreaterThan(0);
    const leaks: string[] = [];
    for (const file of files) {
      const src = await readFile(file, 'utf8');
      // Allow `considerations` to appear if it's wrapped by toBoothSafe on the same line
      // or if it's inside a comment block. We scan every occurrence.
      const lines = src.split(/\r?\n/);
      lines.forEach((line, i) => {
        if (!/\bconsiderations\b/.test(line)) return;
        if (line.trimStart().startsWith('//') || line.trimStart().startsWith('*')) return;
        if (/toBoothSafe\s*\(/.test(line)) return;
        // Allow explicit `R3-safe:` opt-outs (e.g. prisma.case.create writes the
        // considerations column that the doctor consumes).
        if (/\bR3-safe:/.test(line)) return;
        leaks.push(`${relative(process.cwd(), file)}:${i + 1}  ${line.trim()}`);
      });
    }
    expect(
      leaks,
      `Found "considerations" referenced in booth route(s) without toBoothSafe():\n${leaks.join('\n')}`,
    ).toEqual([]);
  });

  it('no booth route literal references `doctorOnly` keys outside a toBoothSafe() call', async () => {
    const files = await listRouteFiles(BOOTH_API);
    const leaks: string[] = [];
    for (const file of files) {
      const src = await readFile(file, 'utf8');
      const lines = src.split(/\r?\n/);
      lines.forEach((line, i) => {
        if (!/\bdoctorOnly\w*\b/.test(line)) return;
        if (line.trimStart().startsWith('//') || line.trimStart().startsWith('*')) return;
        if (/toBoothSafe\s*\(/.test(line)) return;
        // Allow explicit `R3-safe:` opt-outs (e.g. prisma.case.create writes the
        // considerations column that the doctor consumes).
        if (/\bR3-safe:/.test(line)) return;
        leaks.push(`${relative(process.cwd(), file)}:${i + 1}  ${line.trim()}`);
      });
    }
    expect(leaks, `Found "doctorOnly*" in booth route(s):\n${leaks.join('\n')}`).toEqual([]);
  });
});
