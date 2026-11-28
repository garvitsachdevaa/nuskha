// Cron jobs register here: sla/reminders/checkins (Abhinav), radar (Garvit, G8).
import { registerSlaJob } from './sla';

export function registerJobs() {
  registerSlaJob();
}
