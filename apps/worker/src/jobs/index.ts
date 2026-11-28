// Cron jobs register here: sla/reminders/checkins (Abhinav), radar (Garvit, G8).
import { registerSlaJob } from './sla';
import { registerCallsJob } from './calls';

export function registerJobs() {
  registerSlaJob();
  registerCallsJob();
}
