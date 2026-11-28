// SLA job (Abhinav, A1): every minute, nudge / reassign / retry cases. See slaSweep() in @nuskha/domain.
import cron from 'node-cron';
import { slaSweep } from '@nuskha/domain';

let running = false;

export async function runSlaOnce() {
  if (running) return; // never overlap runs
  running = true;
  try {
    const r = await slaSweep();
    if (r.nudged.length || r.reassigned.length || r.retried.length) {
      console.log(`[sla] nudged=${r.nudged.length} reassigned=${r.reassigned.length} retried=${r.retried.length}`);
    }
  } catch (e) {
    // A missing/unreachable DB must not crash the worker.
    console.warn('[sla] sweep failed:', e instanceof Error ? e.message : e);
  } finally {
    running = false;
  }
}

export function registerSlaJob() {
  cron.schedule('* * * * *', runSlaOnce);
}
