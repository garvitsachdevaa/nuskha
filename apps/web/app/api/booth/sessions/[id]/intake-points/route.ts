import { NextResponse } from 'next/server';
import { translateForPatient } from '@nuskha/providers';
import type { LangCode } from '@nuskha/contracts';
import { withKeyHandling } from '@/lib/api';
import { guard } from '../_shared';

export const dynamic = 'force-dynamic';

const TITLE_EN = 'Is this what you told us?';
const CHANGE_EN = 'Change something';

/** Translate a short UI label; fall back to English rather than failing the screen. */
async function label(text: string, lang: LangCode): Promise<string> {
  if (lang === 'en-IN') return text;
  try {
    return await translateForPatient(text, { to: lang, context: { kind: 'reply' } });
  } catch {
    return text;
  }
}

// GET /api/booth/sessions/[id]/intake-points: the bullet points the patient is asked to confirm,
// in their language (with English), plus the screen's labels. Patient-facing: only what the
// patient said; never considerations (R3).
export const GET = withKeyHandling(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const g = await guard(id);
  if ('response' in g) return g.response;
  const lang = (g.session.language ?? 'en-IN') as LangCode;
  const intake = g.ctx.intake;
  const en = intake?.points ?? [];
  const patient = intake?.pointsPatient?.length === en.length ? intake.pointsPatient : en;
  const [title, change] = await Promise.all([label(TITLE_EN, lang), label(CHANGE_EN, lang)]);
  return NextResponse.json({
    points: en.map((p, i) => ({ en: p, patient: patient[i] ?? p })),
    confirmed: !!intake?.confirmed,
    labels: { title, titleEn: TITLE_EN, change, changeEn: CHANGE_EN },
  });
});
