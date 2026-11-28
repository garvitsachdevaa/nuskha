// OWNER: Garvit. Disease radar outbreak detection, every 5 minutes (and once at startup).
import cron from 'node-cron';
import { detectAlerts } from '@nuskha/domain';

let running = false;

export async function runRadarDetection() {
  if (running) return; // never overlap runs
  running = true;
  try {
    const alerts = await detectAlerts();
    if (alerts.length) {
      console.log(`[radar] ${alerts.length} new alert(s): ${alerts.map((a) => `${a.cluster}@${a.areaCode}`).join(', ')}`);
    }
  } catch (e) {
    // DB not ready yet, etc. Log and try again next tick; never crash the worker.
    console.warn('[radar] detection failed:', e instanceof Error ? e.message : e);
  } finally {
    running = false;
  }
}

export function registerRadarJob() {
  cron.schedule('*/5 * * * *', runRadarDetection);
  void runRadarDetection();
}
