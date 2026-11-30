import { NextResponse } from 'next/server';
import { providers } from '@nuskha/providers';
import type { LangCode } from '@nuskha/contracts';
import { withKeyHandling } from '@/lib/api';
import { guard } from '../_shared';

export const dynamic = 'force-dynamic';

const HINDI_DIGITS: Record<string, string> = {
  'शून्य': '0', 'जीरो': '0', 'सिफर': '0',
  'एक': '1', 'दो': '2', 'तीन': '3', 'चार': '4', 'पाँच': '5', 'पांच': '5',
  'छह': '6', 'छे': '6', 'सात': '7', 'आठ': '8', 'नौ': '9',
};
const TELUGU_DIGITS: Record<string, string> = {
  'సున్నా': '0', 'జీరో': '0',
  'ఒకటి': '1', 'రెండు': '2', 'మూడు': '3', 'నాలుగు': '4',
  'ఐదు': '5', 'ఆరు': '6', 'ఏడు': '7', 'ఎనిమిది': '8', 'తొమ్మిది': '9',
};
const ENGLISH_DIGITS: Record<string, string> = {
  zero: '0', oh: '0', one: '1', two: '2', three: '3', four: '4',
  five: '5', six: '6', seven: '7', eight: '8', nine: '9',
};

function extractDigits(text: string): string {
  // First: any explicit digits in the transcript.
  const direct = text.replace(/[^0-9]/g, '');
  if (direct.length >= 6) return direct;

  // Else: word-level recognition, union across languages.
  const words = text.toLowerCase().split(/\s+/);
  let out = '';
  for (const w of words) {
    const cleaned = w.replace(/[.,!?;:\-–]/g, '');
    const mapped =
      ENGLISH_DIGITS[cleaned] ??
      HINDI_DIGITS[cleaned] ??
      TELUGU_DIGITS[cleaned];
    if (mapped) out += mapped;
  }
  return out;
}

/**
 * Patient speaks digits (for phone number, age, etc.). STT → best-effort digit parse.
 * Returns the extracted digits and the raw transcript so the UI can confirm with the patient.
 */
export const POST = withKeyHandling(
  async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;

    const form = await req.formData();
    const file = form.get('audio');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'audio required' }, { status: 400 });
    }
    const buf = Buffer.from(await file.arrayBuffer());
    const lang = (g.session.language ?? 'en-IN') as LangCode;

    const stt = await providers.stt().stt(buf, {
      mimeType: file.type || 'audio/webm',
      language: lang,
    });
    const digits = extractDigits(stt.text);
    return NextResponse.json({
      ok: true,
      transcript: stt.text,
      digits,
      confidence: stt.confidence,
    });
  },
);
