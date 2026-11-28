// Exports every fixed patient-facing phrase (calls, follow-up, printed labels) to a Markdown sheet for
// native-speaker review (A9). Re-run after edits:  npx tsx scripts/abhinav-export-phrases.ts
import { writeFileSync, mkdirSync } from 'node:fs';
import { CALL_PHRASES, FOLLOWUP_PHRASES } from '../packages/domain/src/index';
import { EN, labelsFor } from '../apps/web/app/rx/_lib/labels';

const LANGS = ['en-IN', 'hi-IN', 'te-IN', 'ta-IN'] as const;
const sample = (v: unknown): string => {
  if (typeof v === 'string') return v;
  if (typeof v === 'function') return String((v as (...a: string[]) => string)('Shubham', 'Dr. Mehta', 'Pantoprazole (acidity)'));
  if (v && typeof v === 'object') return Object.entries(v as Record<string, string>).map(([k, x]) => `${k}: ${x}`).join(' · ');
  return String(v);
};
const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

function table(title: string, get: (lang: string) => Record<string, unknown> | null) {
  const en = get('en-IN')!;
  const rows = Object.keys(en).map((key) => `| \`${key}\` | ${LANGS.map((l) => esc(sample(get(l)?.[key] ?? '—'))).join(' | ')} |`);
  return [`## ${title}`, '', `| key | ${LANGS.join(' | ')} |`, `|---|${LANGS.map(() => '---').join('|')}|`, ...rows, ''].join('\n');
}

const md = [
  '# Patient-facing phrases: native-speaker review (Abhinav, A9)',
  '',
  'DEMO wording written by the team/AI. Please mark corrections inline (or in a PR comment) for Hindi, Telugu and Tamil.',
  'Placeholders in examples: name = Shubham, doctor = Dr. Mehta, medicine = Pantoprazole (acidity).',
  'Languages without a column fall back to English for these fixed lines (prescription content itself is still translated).',
  '',
  table('Calls (disclosure, explanation, teach-back, consent)', (l) => (CALL_PHRASES[l] as unknown as Record<string, unknown>) ?? null),
  table('Reminders and check-ins (R7)', (l) => (FOLLOWUP_PHRASES[l] as unknown as Record<string, unknown>) ?? null),
  table('Printed prescription labels', (l) => (l === 'en-IN' ? (EN as unknown as Record<string, unknown>) : ((labelsFor(l) as unknown as Record<string, unknown>) ?? null))),
].join('\n');

mkdirSync('docs/review', { recursive: true });
writeFileSync('docs/review/abhinav-phrases.md', md);
console.log('wrote docs/review/abhinav-phrases.md');
