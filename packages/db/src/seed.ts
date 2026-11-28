// Demo seed. Idempotent: wipes demo tables in dependency order, then recreates them.
//   pnpm db:seed               -> always reset + seed
//   tsx src/seed.ts --if-empty -> do nothing if any Booth exists (used by docker on every `up`)
// Before a live demo, prefer `pnpm db:seed:demo` (also clears visit files and checks DEMO_MODE).
import { prisma } from './index';
import { seedBase, wipeAll } from './seed-data';

async function main() {
  if (process.argv.includes('--if-empty')) {
    const existing = await prisma.booth.count();
    if (existing > 0) {
      console.log('[seed] data already present, skipping (--if-empty)');
      return;
    }
  }
  await wipeAll();
  const { radarEvents } = await seedBase();
  console.log(`[seed] booths 2, doctors 3, users 6, patients 2, radar events ${radarEvents}. Demo password: demo1234`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
