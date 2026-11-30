import { NextResponse } from 'next/server';
import type { LangCode } from '@nuskha/contracts';
import { providers, translateForPatient } from '@nuskha/providers';
import { applyCorrection, type CorrectionField } from '@nuskha/agents';
import { withKeyHandling } from '@/lib/api';
import { saveFile } from '@/lib/storage';
import { addresseeOf, guard } from '../../_shared';

export const dynamic = 'force-dynamic';

/**
 * Voice correction on a single confirmation line. Multipart form:
 *   audio: Blob
 *   lineId: string
 *   field: CorrectionField
 *   lineEn: string         // the original English line (for the agent's context)
 *   valueBefore: string    // current value being corrected
 */
export const POST = withKeyHandling(
  async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;
    const form = await req.formData();
    const audio = form.get('audio');
    const lineId = String(form.get('lineId') ?? '');
    const field = String(form.get('field') ?? 'other') as CorrectionField;
    const lineEn = String(form.get('lineEn') ?? '');
    const valueBefore = String(form.get('valueBefore') ?? '');
    if (!(audio instanceof File) || !lineId) {
      return NextResponse.json({ error: 'audio and lineId required' }, { status: 400 });
    }

    const lang = (g.session.language ?? 'en-IN') as LangCode;
    const who = await addresseeOf(g.session);
    const buf = Buffer.from(await audio.arrayBuffer());
    const stt = await providers.stt().stt(buf, {
      mimeType: audio.type || 'audio/webm',
      language: lang,
    });
    const correctionTextEn =
      lang === 'en-IN'
        ? stt.text
        : await providers.translate().translate(stt.text, { from: lang, to: 'en-IN' });

    const result = await applyCorrection({
      lineEn,
      field,
      valueBefore,
      correctionTextEn,
    });

    if (!result.accepted) {
      return NextResponse.json({
        ok: true,
        accepted: false,
        transcript: stt.text,
        rationale: result.rationale,
      });
    }

    // Re-read the corrected line to the patient (R6).
    const newLineEn = lineEn.replace(valueBefore, result.valueAfter ?? valueBefore);
    const newLinePatient =
      lang === 'en-IN'
        ? newLineEn
        : await translateForPatient(newLineEn, { to: lang, context: { kind: 'points', ...(who ? { addressee: who } : {}) } });
    let audioUrl: string | null = null;
    try {
      const out = await providers.tts().tts(newLinePatient, { language: lang });
      const ext = out.mimeType.includes('mpeg') ? 'mp3' : out.mimeType.includes('ogg') ? 'ogg' : 'wav';
      audioUrl = await saveFile(out.audio, ext, 'audio');
    } catch {
      // keep text-only on TTS failure
    }

    return NextResponse.json({
      ok: true,
      accepted: true,
      transcript: stt.text,
      valueAfter: result.valueAfter,
      newLineEn,
      newLinePatient,
      audioUrl,
      rationale: result.rationale,
    });
  },
);
