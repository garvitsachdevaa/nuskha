// Cron jobs register here: sla/calls/reminders/checkins (Abhinav), radar (Garvit, G8).
import { registerSlaJob } from './sla';
import { registerCallsJob } from './calls';
import { registerRemindersJob } from './reminders';
import { registerCheckinsJob } from './checkins';
import { registerRadarJob } from './radar';

export function registerJobs() {
  registerSlaJob();
  registerCallsJob();
  registerRemindersJob();
  registerCheckinsJob();
  registerRadarJob();
}
