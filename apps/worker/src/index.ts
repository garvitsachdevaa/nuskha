// apps/worker — OWNER: Garvit. Realtime server + cron jobs.
import { config } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Load the repo-root .env only if it exists (zero-.env rule: everything has a default).
const rootEnv = resolve(process.cwd(), '../../.env');
if (existsSync(rootEnv)) config({ path: rootEnv });

const { startRealtime } = await import('./socket');
const { registerJobs } = await import('./jobs/index');

startRealtime();
registerJobs();
