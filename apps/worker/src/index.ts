// apps/worker — OWNER: Garvit. Realtime server + cron jobs.
// G5 replaces the placeholder server in socket.ts with Socket.IO + /internal/emit.
import { startRealtime } from './socket';
import { registerJobs } from './jobs';

startRealtime();
registerJobs();
