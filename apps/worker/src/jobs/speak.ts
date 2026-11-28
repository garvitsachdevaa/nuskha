// Call-audio cache for worker-built scripts: same folder as the web app's lib/storage.ts
// (repo root + STORAGE_DIR, default "storage"), so /api/files/tts/... serves it.
import path from 'node:path';
import { fileSpeaker } from '@nuskha/domain';

const repoRoot = path.resolve(process.cwd(), '../..');
export const workerSpeak = fileSpeaker(path.resolve(repoRoot, process.env.STORAGE_DIR ?? 'storage'));
