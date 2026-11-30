// Reset everything for a fresh demo run (G11):
//   - deletes ALL rows and re-creates the G3 seed + radar warm-up (Kothapalli at 5 FEVER_RASH vs usual 3);
//   - deletes per-visit files (voice recordings, uploaded reports, dictation, signatures); keeps the TTS
//     and translation caches (faster first prompts) and Dev's voice samples / A-B files.
//
//   Local:  pnpm db:seed:demo
//   Docker: docker compose exec web pnpm --filter @nuskha/db seed:demo
//
// Refuses to run when DEMO_MODE=false (a real deployment), unless --force is given.
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { prisma } from './index';
import { seedBase, wipeAll } from './seed-data';

// Per-visit files written by the booth (audio), doctor app (dictations, signatures, voice-consent) and reports.
// Kept: tts/ and i18n-cache/ (caches that make the demo faster), ab/ and samples/ (Dev's voice evidence).
const VISIT_FOLDERS = ['audio', 'utterances', 'reports', 'dictations', 'signatures', 'voice-consent', 'misc'];

async function main() {
  if (process.env.DEMO_MODE === 'false' && !process.argv.includes('--force')) {
    console.error('[seed:demo] DEMO_MODE=false: refusing to wipe a non-demo database. Use --force if you are sure.');
    process.exitCode = 1;
    return;
  }

  const started = Date.now();
  await wipeAll();
  const { radarEvents } = await seedBase();

  // packages/db runs with cwd = packages/db; storage lives at the repo root unless STORAGE_DIR is absolute.
  const storageRoot = path.resolve(process.cwd(), '../..', process.env.STORAGE_DIR ?? 'storage');
  for (const f of VISIT_FOLDERS) await rm(path.join(storageRoot, f), { recursive: true, force: true });

  console.log(`[seed:demo] reset done in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  console.log(`
  Ready for the demo
  ------------------
  Booth (operator)   http://localhost:3000/booth        operator@nuskha.dev / demo1234
                     patient ID: ABHA 91000000000001 (Shubham) / 91000000000002 (Lakshmi), or the phone
  Doctor             http://localhost:3000/doctor       dr.rao@nuskha.dev   / demo1234
  Phone simulator    http://localhost:3000/dev/phone/demo
  Government radar   http://localhost:3000/gov/radar    dso@nuskha.dev      / demo1234
  Patient app        http://localhost:3000/patient      9000000001 + OTP ${process.env.DEMO_OTP || '123456'}

  Radar: Kothapalli FEVER_RASH = 5 this week (usual 3). One more fever+rash case raises the alert.
  Seeded: 2 booths, 3 doctors, 6 staff users, 2 patients, ${radarEvents} radar events. Storage: ${storageRoot}
`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
