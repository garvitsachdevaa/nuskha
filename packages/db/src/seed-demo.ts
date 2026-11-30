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
  const r = await seedBase();

  // packages/db runs with cwd = packages/db; storage lives at the repo root unless STORAGE_DIR is absolute.
  const storageRoot = path.resolve(process.cwd(), '../..', process.env.STORAGE_DIR ?? 'storage');
  for (const f of VISIT_FOLDERS) await rm(path.join(storageRoot, f), { recursive: true, force: true });

  console.log(`[seed:demo] reset done in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  console.log(`
  Ready for the demo (password demo1234 for every staff login; the login pages also have one-click demo buttons)
  ------------------
  Booth (operator)   http://localhost:3000/booth        operator@nuskha.dev (Kothapalli); also operator.nalgonda / .miryalaguda / .chivvemla / .wyra
                     patient ID: ABHA 91000000000001 (Shubham, first visit) / 91000000000002 (Lakshmi) / 91000000000003 (Ravi), or the phone
  Doctor             http://localhost:3000/doctor       dr.rao (3 open cases), dr.mehta (1), dr.sharma (2), dr.begum (1), dr.iyer (off), dr.kumar (not verified)
  Phone simulator    http://localhost:3000/dev/phone/demo
  Government         http://localhost:3000/gov          gov@nuskha.dev (admin) · dso@nuskha.dev (surveillance)
  Patient app        http://localhost:3000/patient      9000000002 (Lakshmi) or 9000000003 (Ravi) + OTP ${process.env.DEMO_OTP || '123456'}

  Radar: Kothapalli FEVER_RASH = 5 this week (usual 3): one more fever+rash case raises the alert.
         Open alerts: Miryalaguda fever (under review), Chivvemla diarrhoea (new). Past: Wyra jaundice (confirmed), Nalgonda cough (dismissed).
  Seeded: ${r.booths} booths, ${r.doctors} doctors, ${r.users} staff logins, ${r.patients + 10} patients, ${r.cases} cases, ${r.radarEvents} radar events, ${r.alerts} alerts. Storage: ${storageRoot}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
