// Local file storage (audio, reports, TTS cache). Files are served by /api/files/[...path].
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

// apps/web runs with cwd = apps/web (dev and docker), so the repo root is two levels up.
// STORAGE_DIR may be absolute (docker: /repo/storage) or relative to the repo root (default: storage).
const repoRoot = path.resolve(process.cwd(), '../..');
export const STORAGE_ROOT = path.resolve(repoRoot, process.env.STORAGE_DIR ?? 'storage');

/** Resolve a stored relative path, refusing anything that escapes the storage root. */
export function storedPath(rel: string): string | null {
  const full = path.resolve(STORAGE_ROOT, rel);
  return full.startsWith(STORAGE_ROOT + path.sep) ? full : null;
}

export async function saveFile(buf: Buffer, ext: string, folder = 'misc'): Promise<string> {
  const cleanFolder = folder.replace(/[^a-z0-9/_-]/gi, '');
  const cleanExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
  const name = `${cleanFolder}/${randomUUID()}.${cleanExt}`;
  await mkdir(path.join(STORAGE_ROOT, cleanFolder), { recursive: true });
  await writeFile(path.join(STORAGE_ROOT, name), buf);
  return `/api/files/${name}`;
}

export async function readStored(rel: string): Promise<Buffer> {
  const full = storedPath(rel);
  if (!full) throw new Error('Invalid path');
  return readFile(full);
}
