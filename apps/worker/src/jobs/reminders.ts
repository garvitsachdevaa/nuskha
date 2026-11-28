// Reminders job (Abhinav, A7): every minute, ring due medicine reminders and settle finished ones
// (taken / retry in 10 minutes / missed after 2 attempts; flag after MISSED_DOSE_ALERT_N misses).
import cron from 'node-cron';
import { reminderSweep } from '@nuskha/domain';
import { workerSpeak } from './speak';

let running = false;

export async function runRemindersOnce() {
  if (running) return;
  running = true;
  try {
    const r = await reminderSweep(workerSpeak);
    if (r.fired.length || r.retried.length || r.missed.length) {
      console.log(`[reminders] fired=${r.fired.length} retried=${r.retried.length} missed=${r.missed.length}`);
    }
  } catch (e) {
    console.warn('[reminders] sweep failed:', e instanceof Error ? e.message : e);
  } finally {
    running = false;
  }
}

export function registerRemindersJob() {
  cron.schedule('* * * * *', runRemindersOnce);
}
