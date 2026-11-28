// Calls job (Abhinav, A6): every minute, unanswered rings → NO_ANSWER and retry twice, 2 minutes apart.
import cron from 'node-cron';
import { sweepCalls } from '@nuskha/domain';

let running = false;

export async function runCallsOnce() {
  if (running) return;
  running = true;
  try {
    const r = await sweepCalls();
    if (r.timedOut.length || r.retried.length) console.log(`[calls] timedOut=${r.timedOut.length} retried=${r.retried.length}`);
  } catch (e) {
    console.warn('[calls] sweep failed:', e instanceof Error ? e.message : e);
  } finally {
    running = false;
  }
}

export function registerCallsJob() {
  cron.schedule('* * * * *', runCallsOnce);
}
