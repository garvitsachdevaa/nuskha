// OWNER: Garvit. 🔊 Read-aloud for the patient app: GET ?text=...&lang=te-IN → { audioUrl }.
// Cached by hash under storage/tts/. No speech key → 503 KEY_NOT_SET (the button shows <KeyNotSet />).
import { NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { LANGS, type LangCode } from '@nuskha/contracts';
import { providers } from '@nuskha/providers';
import { requirePatient } from '@/lib/auth';
import { withKeyHandling } from '@/lib/api';
import { saveNamedFile, storedUrlIfExists } from '@/lib/storage';

export const dynamic = 'force-dynamic';

const MAX_TEXT = 1200;

export const GET = withKeyHandling(async (req: Request) => {
  const auth = await requirePatient();
  if (auth instanceof Response) return auth;

  const q = new URL(req.url).searchParams;
  const text = (q.get('text') ?? '').trim().slice(0, MAX_TEXT);
  const lang = q.get('lang') ?? '';
  if (!text || !(LANGS as readonly string[]).includes(lang)) {
    return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  }

  const tts = providers.tts(); // a stub that throws KeyNotSetError on use if no speech key (auto mode)
  const key = createHash('sha256').update(`${process.env.TTS_PROVIDER ?? 'auto'}|${lang}|${text}`).digest('hex').slice(0, 32);
  for (const ext of ['mp3', 'wav']) {
    const cached = await storedUrlIfExists(`tts/patient-${key}.${ext}`);
    if (cached) return NextResponse.json({ audioUrl: cached, cached: true });
  }

  const { audio, mimeType } = await tts.tts(text, { language: lang as LangCode });
  const ext = mimeType.includes('mpeg') || mimeType.includes('mp3') ? 'mp3' : 'wav';
  const audioUrl = await saveNamedFile(audio, 'tts', `patient-${key}.${ext}`);
  return NextResponse.json({ audioUrl, cached: false });
});
