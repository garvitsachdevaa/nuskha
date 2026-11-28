// Check-ins job (Abhinav, A7): from 10:00 IST on check-in days (3, 7, follow-up day), call to ask how the
// patient feels; escalate conservatively (R7). Runs every minute so a late worker still catches up that day.
import cron from 'node-cron';
import { checkinSweep } from '@nuskha/domain';
import { workerSpeak } from './speak';

let running = false;

export async function runCheckinsOnce() {
  if (running) return;
  running = true;
  try {
    const r = await checkinSweep(workerSpeak);
    if (r.fired.length) console.log(`[checkins] fired=${r.fired.length}`);
  } catch (e) {
    console.warn('[checkins] sweep failed:', e instanceof Error ? e.message : e);
  } finally {
    running = false;
  }
}

export function registerCheckinsJob() {
  cron.schedule('* * * * *', runCheckinsOnce);
}
