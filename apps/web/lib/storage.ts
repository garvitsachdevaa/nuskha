// Local file storage (audio, reports, TTS cache). Files are served by /api/files/[...path].
// The `turbopackIgnore` comments tell Next's file tracer these are runtime data paths,
// not source files, so it doesn't try to trace (and warn about) the whole project.
import { access, mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

// apps/web runs with cwd = apps/web (dev and docker), so the repo root is two levels up.
// STORAGE_DIR may be absolute (docker: /repo/storage) or relative to the repo root (default: storage).
const repoRoot = path.resolve(/* turbopackIgnore: true */ process.cwd(), '../..');
export const STORAGE_ROOT = path.resolve(/* turbopackIgnore: true */ repoRoot, process.env.STORAGE_DIR ?? 'storage');

/** Absolute path inside storage for a relative path, or null if it would escape the storage root. */
export function storedPath(rel: string): string | null {
  const full = path.resolve(/* turbopackIgnore: true */ STORAGE_ROOT, rel);
  return full.startsWith(STORAGE_ROOT + path.sep) ? full : null;
}

export async function saveFile(buf: Buffer, ext: string, folder = 'misc'): Promise<string> {
  const cleanFolder = folder.replace(/[^a-z0-9/_-]/gi, '');
  const cleanExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
  const name = `${cleanFolder}/${randomUUID()}.${cleanExt}`;
  await mkdir(path.join(/* turbopackIgnore: true */ STORAGE_ROOT, cleanFolder), { recursive: true });
  await writeFile(path.join(/* turbopackIgnore: true */ STORAGE_ROOT, name), buf);
  return `/api/files/${name}`;
}

/** Save under a fixed name (used for content-addressed caches such as TTS). Returns the file URL. */
export async function saveNamedFile(buf: Buffer, folder: string, fileName: string): Promise<string> {
  const rel = `${folder}/${fileName}`;
  const full = storedPath(rel);
  if (!full) throw new Error('Invalid path');
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, buf);
  return `/api/files/${rel}`;
}

/** URL of an already-stored file, or null if it doesn't exist. */
export async function storedUrlIfExists(rel: string): Promise<string | null> {
  const full = storedPath(rel);
  if (!full) return null;
  try {
    await access(full);
    return `/api/files/${rel}`;
  } catch {
    return null;
  }
}

export async function readStored(rel: string): Promise<Buffer> {
  const full = storedPath(rel);
  if (!full) throw new Error('Invalid path');
  return readFile(full);
}
