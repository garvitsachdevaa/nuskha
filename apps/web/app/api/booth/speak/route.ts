// Speak one kiosk prompt in the patient's language (spec §6.2: every prompt is spoken).
// The text is already in that language (from the booth string tree). Audio is stored under a
// content hash, so a repeated prompt is served from disk with no TTS call.
import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { LANGS } from '@nuskha/contracts';
import { providers } from '@nuskha/providers';
import { requireRole } from '@/lib/auth';
import { withKeyHandling } from '@/lib/api';
import { saveNamedFile, storedUrlIfExists } from '@/lib/storage';

export const dynamic = 'force-dynamic';

const Body = z.object({ text: z.string().trim().min(1).max(600), lang: z.enum(LANGS) });

export const POST = withKeyHandling(async (req: Request) => {
  const auth = await requireRole('OPERATOR');
  if (auth instanceof Response) return auth;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  const { text, lang } = parsed.data;

  const hash = createHash('sha256').update(`${process.env.TTS_PROVIDER ?? 'auto'}|${lang}|${text}`).digest('hex').slice(0, 40);
  for (const ext of ['mp3', 'wav', 'ogg']) {
    const hit = await storedUrlIfExists(`tts-prompts/${hash}.${ext}`);
    if (hit) return NextResponse.json({ audioUrl: hit });
  }
  const out = await providers.tts().tts(text, { language: lang });
  const ext = out.mimeType.includes('mpeg') ? 'mp3' : out.mimeType.includes('ogg') ? 'ogg' : 'wav';
  const audioUrl = await saveNamedFile(out.audio, 'tts-prompts', `${hash}.${ext}`);
  return NextResponse.json({ audioUrl });
});
