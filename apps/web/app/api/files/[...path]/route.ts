// OWNER: Garvit. Serves files saved with saveFile().
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { readStored, storedPath } from '@/lib/storage';

export const dynamic = 'force-dynamic';

const TYPES: Record<string, string> = {
  wav: 'audio/wav', mp3: 'audio/mpeg', webm: 'audio/webm', ogg: 'audio/ogg', m4a: 'audio/mp4',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  pdf: 'application/pdf', json: 'application/json', txt: 'text/plain; charset=utf-8',
};

// Audio the phone simulator must play without a login (it's public in demo mode).
const AUDIO_FOLDERS = ['tts', 'utterances'];

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const parts = (await params).path;
  const rel = parts.join('/');
  if (!storedPath(rel)) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

  const folder = parts[0] ?? '';
  const session = await getSession();
  const demoMode = process.env.DEMO_MODE !== 'false';

  if (AUDIO_FOLDERS.includes(folder)) {
    if (!session && !demoMode) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  } else if (folder === 'reports') {
    // TODO(G6): doctors need an active AccessGrant (canAccessCase); patients only their own reports.
    if (!session || session.kind !== 'staff') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: session ? 403 : 401 });
    }
  } else if (!session) {
    return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  }

  let buf: Buffer;
  try {
    buf = await readStored(rel);
  } catch {
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  }
  const ext = rel.split('.').pop()?.toLowerCase() ?? '';
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'content-type': TYPES[ext] ?? 'application/octet-stream',
      'cache-control': 'private, max-age=3600',
      'x-content-type-options': 'nosniff',
    },
  });
}
