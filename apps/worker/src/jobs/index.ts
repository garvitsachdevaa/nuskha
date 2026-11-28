// Cron jobs register here: sla/reminders/checkins (Abhinav), radar (Garvit, G8).
import { registerSlaJob } from './sla';
import { registerCallsJob } from './calls';
import { registerRemindersJob } from './reminders';
import { registerCheckinsJob } from './checkins';

export function registerJobs() {
  registerSlaJob();
  registerCallsJob();
  registerRemindersJob();
  registerCheckinsJob();
}
