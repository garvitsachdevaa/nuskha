// Cron jobs register here: sla/reminders/checkins (Abhinav), radar (Garvit, G8).
import { registerRadarJob } from './radar';

export function registerJobs() {
  registerRadarJob();
}
